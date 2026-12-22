# Copyright 2026 The WPT Dashboard Project. All rights reserved.
# Use of this source code is governed by a BSD-style license that can be
# found in the LICENSE file.

import unittest
from http import HTTPStatus
from unittest.mock import ANY, patch

import filelock

import processor
from main import MAX_ATTEMPTS, MAX_MISSING_ATTEMPTS, app


@patch('filelock.BaseFileLock.acquire')
@patch('main._atomic_write')
@patch('main.processor.process_report')
class TaskHandlerTest(unittest.TestCase):
    def post(self, execution_count=None, queue_name='results-arrival'):
        headers = {'X-AppEngine-TaskName': '12345'}
        if queue_name is not None:
            headers['X-AppEngine-QueueName'] = queue_name
        if execution_count is not None:
            headers['X-AppEngine-TaskExecutionCount'] = str(execution_count)
        with app.test_client() as client:
            return client.post('/api/results/process', headers=headers)

    def test_external_request_rejected(
        self, process_report, _atomic_write, _acquire
    ):
        response = self.post(queue_name=None)
        self.assertEqual(response.status_code, HTTPStatus.FORBIDDEN)
        process_report.assert_not_called()

    def test_lock_busy(self, process_report, _atomic_write, acquire):
        acquire.side_effect = filelock.Timeout('/tmp/results-processor.lock')
        with self.assertLogs('main', level='INFO'):
            response = self.post()
        self.assertEqual(response.status_code, HTTPStatus.SERVICE_UNAVAILABLE)
        process_report.assert_not_called()

    def test_success(self, process_report, _atomic_write, _acquire):
        process_report.return_value = 'processed'
        with self.assertLogs('main', level='INFO'):
            response = self.post()
        self.assertEqual(response.status_code, HTTPStatus.CREATED)
        process_report.assert_called_once_with(
            '12345',
            ANY,
            last_attempt=False,
            last_missing_attempt=False,
        )

    def test_download_failure(self, process_report, _atomic_write, _acquire):
        process_report.side_effect = processor.ArtifactDownloadError(
            'https://example.com/result-2.json?sig=secret',
            'HTTP 500',
            status_code=HTTPStatus.INTERNAL_SERVER_ERROR,
        )
        with self.assertLogs('main', level='ERROR') as lm:
            response = self.post(execution_count=MAX_MISSING_ATTEMPTS - 2)

        # Cloud Tasks retries the task without leaking URLs in the response.
        self.assertEqual(
            response.status_code, HTTPStatus.INTERNAL_SERVER_ERROR)
        self.assertNotIn(b'example.com', response.data)
        self.assertNotIn(b'secret', response.data)
        self.assertEqual(
            lm.output,
            ['ERROR:main:Failed to download '
             'https://example.com/result-2.json: HTTP 500'],
        )
        process_report.assert_called_once_with(
            '12345',
            ANY,
            last_attempt=False,
            last_missing_attempt=False,
        )

    def test_last_missing_attempt(
        self, process_report, _atomic_write, _acquire
    ):
        process_report.return_value = ''
        with self.assertLogs('main', level='INFO'):
            response = self.post(execution_count=MAX_MISSING_ATTEMPTS - 1)
        self.assertEqual(response.status_code, HTTPStatus.NO_CONTENT)
        process_report.assert_called_once_with(
            '12345',
            ANY,
            last_attempt=False,
            last_missing_attempt=True,
        )

    def test_before_last_attempt(
        self, process_report, _atomic_write, _acquire
    ):
        process_report.side_effect = processor.ArtifactDownloadError(
            'https://example.com/result.json', 'HTTP 500', status_code=500)
        with self.assertLogs('main', level='ERROR'):
            response = self.post(execution_count=MAX_ATTEMPTS - 2)
        self.assertEqual(
            response.status_code, HTTPStatus.INTERNAL_SERVER_ERROR)
        process_report.assert_called_once_with(
            '12345',
            ANY,
            last_attempt=False,
            last_missing_attempt=True,
        )

    def test_last_attempt_and_beyond(
        self, process_report, _atomic_write, _acquire
    ):
        for count in (MAX_ATTEMPTS - 1, MAX_ATTEMPTS):
            with self.subTest(execution_count=count):
                process_report.reset_mock()
                process_report.return_value = ''
                with self.assertLogs('main', level='INFO'):
                    response = self.post(execution_count=count)
                self.assertEqual(response.status_code, HTTPStatus.NO_CONTENT)
                process_report.assert_called_once_with(
                    '12345',
                    ANY,
                    last_attempt=True,
                    last_missing_attempt=True,
                )

    def test_malformed_execution_count(
        self, process_report, _atomic_write, _acquire
    ):
        process_report.return_value = 'processed'
        with self.assertLogs('main', level='INFO'):
            response = self.post(execution_count='not-a-number')
        self.assertEqual(response.status_code, HTTPStatus.CREATED)
        process_report.assert_called_once_with(
            '12345',
            ANY,
            last_attempt=False,
            last_missing_attempt=False,
        )


if __name__ == '__main__':
    unittest.main()
