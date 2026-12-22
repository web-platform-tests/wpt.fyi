# Copyright 2019 The WPT Dashboard Project. All rights reserved.
# Use of this source code is governed by a BSD-style license that can be
# found in the LICENSE file.

import json
import os
import subprocess
import tempfile
import unittest
import zipfile
from unittest.mock import MagicMock, call, patch

import requests
from werkzeug.datastructures import MultiDict

import test_util
import wptreport
from processor import (
    ArtifactDownloadError,
    ArtifactNotFoundError,
    Processor,
    process_report,
    sanitize_uri,
)
from test_server import AUTH_CREDENTIALS


def _mock_response(headers=None, iter_content=None, status_error=None):
    response = MagicMock()
    response.__enter__.return_value = response
    response.headers = headers or {}
    if status_error is not None:
        response.raise_for_status.side_effect = status_error
    if iter_content is not None:
        response.iter_content.side_effect = iter_content
    return response


class ProcessorTest(unittest.TestCase):
    def fake_downloads(self, mapping):
        remaining = dict(mapping)

        def _download(path):
            if path not in remaining:
                self.fail('Unexpected download: ' + path)
            response = remaining.pop(path)
            if isinstance(response, Exception):
                raise response
            return response
        return _download

    def fake_download(self, expected_path, response):
        if expected_path is None:
            return self.fake_downloads({})
        return self.fake_downloads({expected_path: response})

    def make_zip(self, members):
        fd, path = tempfile.mkstemp(suffix='.zip')
        os.close(fd)
        self.addCleanup(os.remove, path)
        with zipfile.ZipFile(path, mode='w') as z:
            for name, data in members.items():
                z.writestr(name, data)
        return path

    def test_make_temp_file(self):
        cases = [
            # name, ext, expected prefix
            ('wpt_report.json.gz', '.json.gz', 'wpt_report-'),
            ('safari-preview-results-testharness-15.zip', '.zip',
             'safari-preview-results-testharness-15-'),
            ('wpt_report_1', None, 'wpt_report_1-'),
            ('', None, 'tmp'),
        ]
        with Processor() as p:
            for name, ext, expected in cases:
                fd, path = p._make_temp_file(name, ext)
                os.close(fd)
                self.assertEqual(os.path.dirname(path), p._temp_dir)
                basename = os.path.basename(path)
                self.assertTrue(basename.startswith(expected),
                                f'{basename!r} should start with {expected!r}')
                if ext is not None:
                    self.assertTrue(basename.endswith(ext))

            with self.assertRaises(OSError):
                p._make_temp_file('x' * 500 + '.json', '.json')

    def test_make_temp_file_rejects_separators(self):
        names = ['a' + os.sep + 'b', os.sep + 'a', 'a' + os.sep]
        if os.altsep:
            names.append('a' + os.altsep + 'b')
        with Processor() as p:
            for name in names:
                with self.subTest(name=name):
                    with self.assertRaises(ValueError):
                        p._make_temp_file(name, None)

    def test_known_extension(self):
        self.assertEqual(
            Processor.known_extension('https://wpt.fyi/test.json.gz'),
            '.json.gz')
        self.assertEqual(
            Processor.known_extension('https://wpt.fyi/test.txt.gz'),
            '.txt.gz')
        self.assertEqual(
            Processor.known_extension('https://wpt.fyi/test.json'), '.json')
        self.assertEqual(
            Processor.known_extension('https://wpt.fyi/test.txt'), '.txt')
        self.assertEqual(
            Processor.known_extension('artifact.zip'), '.zip')

    def test_download(self):
        with Processor() as p:
            p._download_gcs = self.fake_download(
                'gs://wptd/foo/bar.json', '/fake/bar.json')
            p._download_http = self.fake_download(
                'https://wpt.fyi/test.txt.gz', '/fake/test.txt.gz')

            p.download(
                ['gs://wptd/foo/bar.json'],
                ['https://wpt.fyi/test.txt.gz'],
                [])
            self.assertListEqual(p.results, ['/fake/bar.json'])
            self.assertListEqual(p.screenshots, ['/fake/test.txt.gz'])

    def test_download_azure(self):
        with Processor() as p:
            p._download_gcs = self.fake_download(None, None)
            p._download_http = self.fake_download(
                'https://wpt.fyi/artifact.zip', 'artifact_test.zip')

            p.download([], [], ['https://wpt.fyi/artifact.zip'])
            self.assertEqual(len(p.results), 2)
            self.assertTrue(p.results[0].endswith(
                '/artifact_test/wpt_report_1.json'))
            self.assertTrue(p.results[1].endswith(
                '/artifact_test/wpt_report_2.json'))
            self.assertEqual(len(p.screenshots), 2)
            self.assertTrue(p.screenshots[0].endswith(
                '/artifact_test/wpt_screenshot_1.txt'))
            self.assertTrue(p.screenshots[1].endswith(
                '/artifact_test/wpt_screenshot_2.txt'))

    def test_download_azure_errors(self):
        with Processor() as p:
            p._download_gcs = self.fake_download(None, None)
            p._download_http = self.fake_download(None, None)

            # Incorrect param combinations (both results & azure_url):
            with self.assertRaises(AssertionError):
                p.download(['https://wpt.fyi/test.json.gz'],
                           [],
                           ['https://wpt.fyi/artifact.zip'])

            # Download failure: the error should be raised.
            error = ArtifactDownloadError(
                'https://wpt.fyi/artifact.zip', 'HTTP 500', status_code=500)
            p._download_http = self.fake_download(
                'https://wpt.fyi/artifact.zip', error)
            with self.assertRaises(ArtifactDownloadError) as cm:
                p.download([], [], ['https://wpt.fyi/artifact.zip'])
            self.assertIs(cm.exception, error)
            self.assertEqual(len(p.results), 0)

    def test_sanitize_uri(self):
        cases = [
            (
                'https://example.com/a/b.zip?sv=2024&sig=secret#frag',
                'https://example.com/a/b.zip',
            ),
            (
                'https://user:pass@example.com:8443/report.json?token=xyz',
                'https://example.com:8443/report.json',
            ),
            (
                'http://[::1]:8080/test.json?a=1',
                'http://[::1]:8080/test.json',
            ),
            (
                'gs://wptd-results-buffer/uploader/id/0.json',
                'gs://wptd-results-buffer/uploader/id/0.json',
            ),
            (
                'https://example.com:99999/bad-port?sig=secret',
                'https://example.com/bad-port',
            ),
        ]
        for raw, expected in cases:
            with self.subTest(raw=raw):
                self.assertEqual(sanitize_uri(raw), expected)

    def test_artifact_download_error_properties(self):
        not_found = ArtifactNotFoundError(
            'https://example.com/r.json?sig=secret')
        self.assertEqual(not_found.uri, 'https://example.com/r.json')
        self.assertEqual(not_found.status_code, 404)
        self.assertTrue(not_found.is_missing)
        self.assertEqual(
            str(not_found),
            'Failed to download https://example.com/r.json: HTTP 404',
        )

        gone = ArtifactDownloadError(
            'https://example.com/r.json', 'HTTP 410', status_code=410)
        self.assertTrue(gone.is_missing)

        for code in (401, 403, 429, 500, None):
            err = ArtifactDownloadError(
                'https://example.com/r.json', 'err', status_code=code)
            self.assertFalse(err.is_missing)

    def test_download_azure_partial_failure(self):
        with Processor() as p:
            p._download_gcs = self.fake_download(None, None)
            error = ArtifactDownloadError(
                'https://wpt.fyi/artifact2.zip', 'HTTP 500', status_code=500)
            # artifact3.zip is absent from the mapping, so requesting it would
            # fail the test.
            p._download_http = self.fake_downloads({
                'https://wpt.fyi/artifact1.zip': 'artifact_test.zip',
                'https://wpt.fyi/artifact2.zip': error,
            })
            with self.assertRaises(ArtifactDownloadError) as cm:
                p.download([], [], [
                    'https://wpt.fyi/artifact1.zip',
                    'https://wpt.fyi/artifact2.zip',
                    'https://wpt.fyi/artifact3.zip',
                ])
            self.assertIs(cm.exception, error)

    def test_download_result_failure(self):
        with Processor() as p:
            error = ArtifactNotFoundError(
                'https://wpt.fyi/wpt_report_2.json.gz')
            p._download_gcs = self.fake_download(None, None)
            p._download_http = self.fake_downloads({
                'https://wpt.fyi/wpt_report_1.json.gz': '/fake/1.json.gz',
                'https://wpt.fyi/wpt_report_2.json.gz': error,
            })
            with self.assertRaises(ArtifactNotFoundError):
                p.download(
                    [
                        'https://wpt.fyi/wpt_report_1.json.gz',
                        'https://wpt.fyi/wpt_report_2.json.gz',
                        'https://wpt.fyi/wpt_report_3.json.gz',
                    ],
                    ['https://wpt.fyi/screenshot.txt.gz'],
                    [],
                )
            self.assertEqual(len(p.results), 0)

    def test_download_screenshot_failures(self):
        with Processor() as p:
            p._download_gcs = self.fake_download(None, None)
            # HTTP 404 is skipped immediately on any attempt.
            p._download_http = self.fake_downloads({
                'https://wpt.fyi/r.json.gz': '/fake/r.json.gz',
                'https://wpt.fyi/s1.txt.gz': ArtifactNotFoundError(
                    'https://wpt.fyi/s1.txt.gz'),
                'https://wpt.fyi/s2.txt.gz': '/fake/s2.txt.gz',
            })
            with self.assertLogs('processor', level='ERROR'):
                p.download(
                    ['https://wpt.fyi/r.json.gz'],
                    ['https://wpt.fyi/s1.txt.gz', 'https://wpt.fyi/s2.txt.gz'],
                    [],
                )
            self.assertListEqual(p.results, ['/fake/r.json.gz'])
            self.assertListEqual(p.screenshots, ['/fake/s2.txt.gz'])

            # HTTP 410 raises until last_missing_attempt, then is skipped.
            gone = ArtifactDownloadError(
                'https://wpt.fyi/s1.txt.gz', 'HTTP 410', status_code=410)
            p._download_http = self.fake_downloads({
                'https://wpt.fyi/r.json.gz': '/fake/r.json.gz',
                'https://wpt.fyi/s1.txt.gz': gone,
            })
            with self.assertRaises(ArtifactDownloadError) as cm:
                p.download(
                    ['https://wpt.fyi/r.json.gz'],
                    ['https://wpt.fyi/s1.txt.gz', 'https://wpt.fyi/s2.txt.gz'],
                    [],
                )
            self.assertIs(cm.exception, gone)

            p._download_http = self.fake_downloads({
                'https://wpt.fyi/r.json.gz': '/fake/r.json.gz',
                'https://wpt.fyi/s1.txt.gz': gone,
                'https://wpt.fyi/s2.txt.gz': '/fake/s2.txt.gz',
            })
            with self.assertLogs('processor', level='ERROR'):
                p.download(
                    ['https://wpt.fyi/r.json.gz'],
                    ['https://wpt.fyi/s1.txt.gz', 'https://wpt.fyi/s2.txt.gz'],
                    [],
                    last_missing_attempt=True,
                )
            self.assertListEqual(p.screenshots, ['/fake/s2.txt.gz'])

            # HTTP 500 still raises at last_missing_attempt (even alongside a
            # skipped 410), and is skipped once last_attempt is True.
            server_err = ArtifactDownloadError(
                'https://wpt.fyi/s2.txt.gz', 'HTTP 500', status_code=500)
            p._download_http = self.fake_downloads({
                'https://wpt.fyi/r.json.gz': '/fake/r.json.gz',
                'https://wpt.fyi/s1.txt.gz': gone,
                'https://wpt.fyi/s2.txt.gz': server_err,
            })
            with self.assertLogs('processor', level='ERROR'):
                with self.assertRaises(ArtifactDownloadError) as cm:
                    p.download(
                        ['https://wpt.fyi/r.json.gz'],
                        [
                            'https://wpt.fyi/s1.txt.gz',
                            'https://wpt.fyi/s2.txt.gz',
                            'https://wpt.fyi/s3.txt.gz',
                        ],
                        [],
                        last_missing_attempt=True,
                    )
            self.assertIs(cm.exception, server_err)

            p._download_http = self.fake_downloads({
                'https://wpt.fyi/r.json.gz': '/fake/r.json.gz',
                'https://wpt.fyi/s1.txt.gz': server_err,
                'https://wpt.fyi/s2.txt.gz': '/fake/s2.txt.gz',
            })
            p._download_gcs = self.fake_downloads({
                'gs://wptd/s3.db': ArtifactDownloadError(
                    'gs://wptd/s3.db', 'gsutil exited with status 1'),
            })
            with self.assertLogs('processor', level='ERROR'):
                p.download(
                    ['https://wpt.fyi/r.json.gz'],
                    [
                        'https://wpt.fyi/s1.txt.gz',
                        'gs://wptd/s3.db',
                        'https://wpt.fyi/s2.txt.gz',
                    ],
                    [],
                    last_attempt=True,
                )
            self.assertListEqual(p.screenshots, ['/fake/s2.txt.gz'])

    @patch('gsutil.copy')
    def test_download_gcs_failure(self, copy):
        copy.side_effect = subprocess.CalledProcessError(
            1, ['gsutil', '-m', 'cp', 'gs://wptd/foo/bar.json', '/tmp/x'])
        with Processor() as p:
            with self.assertRaises(ArtifactDownloadError) as cm:
                p._download_gcs('gs://wptd/foo/bar.json')
            self.assertEqual(cm.exception.uri, 'gs://wptd/foo/bar.json')
            self.assertIsNone(cm.exception.status_code)
            self.assertFalse(cm.exception.is_missing)
            self.assertEqual(
                str(cm.exception),
                'Failed to download gs://wptd/foo/bar.json: '
                'gsutil exited with status 1',
            )

    @patch('processor.time.sleep')
    @patch('requests.get')
    def test_download_http_stream_retry_succeeds(self, get, sleep):
        def flaky_stream(chunk_size):
            yield b'partial'
            raise requests.exceptions.ChunkedEncodingError('Connection broken')

        first = _mock_response(iter_content=flaky_stream)
        second = _mock_response(iter_content=lambda chunk_size: [b'complete'])
        get.side_effect = [first, second]

        with Processor() as p:
            path = p._download_http('https://wpt.fyi/wpt_report.json')
            with open(path, 'rb') as f:
                self.assertEqual(f.read(), b'complete')
            # Partial file from the failed first attempt was removed.
            self.assertEqual(os.listdir(p._temp_dir), [os.path.basename(path)])
        sleep.assert_called_once_with(1)
        first.__exit__.assert_called_once()
        second.__exit__.assert_called_once()

    @patch('processor.time.sleep')
    @patch('requests.get')
    def test_download_http_stream_failure(self, get, sleep):
        def broken_stream(chunk_size):
            yield b'partial'
            raise requests.exceptions.ChunkedEncodingError(
                'https://blob.example/x?sig=secret')

        first = _mock_response(iter_content=broken_stream)
        second = _mock_response(iter_content=broken_stream)
        get.side_effect = [first, second]

        with Processor() as p:
            with self.assertRaises(ArtifactDownloadError) as cm:
                p._download_http('https://wpt.fyi/wpt_report.json?sig=orig')
            self.assertEqual(cm.exception.uri,
                             'https://wpt.fyi/wpt_report.json')
            self.assertIsNone(cm.exception.status_code)
            self.assertEqual(
                str(cm.exception),
                'Failed to download https://wpt.fyi/wpt_report.json: '
                'ChunkedEncodingError',
            )
            self.assertEqual(os.listdir(p._temp_dir), [])
        sleep.assert_called_once_with(1)
        first.__exit__.assert_called_once()
        second.__exit__.assert_called_once()

    @patch('processor.time.sleep')
    @patch('requests.get')
    def test_download_http_closes_response_on_error(self, get, sleep):
        resp_obj = MagicMock(status_code=500)
        err = requests.HTTPError(
            '500 Server Error for url: https://blob.example/x?sig=secret',
            response=resp_obj,
        )
        first = _mock_response(status_error=err)
        second = _mock_response(status_error=err)
        get.side_effect = [first, second]

        with Processor() as p:
            with self.assertRaises(ArtifactDownloadError) as cm:
                p._download_http('https://wpt.fyi/wpt_report.json')
            self.assertEqual(cm.exception.status_code, 500)
            self.assertNotIn('secret', str(cm.exception))
        sleep.assert_called_once_with(1)
        first.__exit__.assert_called_once()
        second.__exit__.assert_called_once()

    @patch('processor.time.sleep')
    @patch('requests.get')
    def test_download_http_error_without_response(self, get, _sleep):
        get.side_effect = [
            _mock_response(status_error=requests.HTTPError('boom')),
            _mock_response(status_error=requests.HTTPError('boom')),
        ]
        with Processor() as p:
            with self.assertRaises(ArtifactDownloadError) as cm:
                p._download_http('https://wpt.fyi/wpt_report.json')
            self.assertIsNone(cm.exception.status_code)
            self.assertEqual(
                str(cm.exception),
                'Failed to download https://wpt.fyi/wpt_report.json: '
                'HTTPError',
            )

    def test_download_github(self):
        with Processor() as p:
            p._download_gcs = self.fake_download(None, None)
            p._download_http = self.fake_download(
                'https://wpt.fyi/artifact.zip',
                'artifact_test_github.zip')

            p.download([], [], ['https://wpt.fyi/artifact.zip'])
            self.assertEqual(len(p.results), 1)
            self.assertTrue(p.results[0].endswith(
                '/wpt_report_2.json'))
            self.assertEqual(len(p.screenshots), 1)
            self.assertTrue(p.screenshots[0].endswith(
                '/wpt_screenshot_2.txt'))

    def test_download_numberless(self):
        with Processor() as p:
            p._download_gcs = self.fake_download(None, None)
            p._download_http = self.fake_download(
                'https://wpt.fyi/artifact.zip',
                'artifact_test_numberless.zip')

            p.download([], [], ['https://wpt.fyi/artifact.zip'])
            self.assertEqual(len(p.results), 1)
            self.assertTrue(p.results[0].endswith(
                '/wpt_report.json'))
            self.assertEqual(len(p.screenshots), 1)
            self.assertTrue(p.screenshots[0].endswith(
                '/wpt_screenshot.txt'))

    def test_download_archives_colliding_names(self):
        with Processor() as p:
            p._download_gcs = self.fake_download(None, None)
            p._download_http = self.fake_downloads({
                'https://wpt.fyi/a.zip': self.make_zip({
                    'wpt_report_1.json': b'report-a',
                    'wpt_screenshot_1.txt': b'shot-a',
                }),
                'https://wpt.fyi/b.zip': self.make_zip({
                    'wpt_report_1.json': b'report-b',
                    'wpt_screenshot_1.txt': b'shot-b',
                }),
            })

            p.download(
                [], [], ['https://wpt.fyi/a.zip', 'https://wpt.fyi/b.zip'])

            reports = []
            for path in p.results:
                with open(path, 'rb') as f:
                    reports.append(f.read())
            self.assertEqual(reports, [b'report-a', b'report-b'])

            screenshots = []
            for path in p.screenshots:
                with open(path, 'rb') as f:
                    screenshots.append(f.read())
            self.assertEqual(screenshots, [b'shot-a', b'shot-b'])

    def test_download_archive_duplicate_basenames(self):
        with Processor() as p:
            p._download_gcs = self.fake_download(None, None)
            p._download_http = self.fake_download(
                'https://wpt.fyi/artifact.zip', self.make_zip({
                    'a/wpt_report_1.json': b'report-a',
                    'a/wpt_screenshot_1.txt': b'shot-a',
                    'b/wpt_report_1.json': b'report-b',
                    'b/wpt_screenshot_1.txt': b'shot-b',
                }))

            p.download([], [], ['https://wpt.fyi/artifact.zip'])

            reports = []
            for path in p.results:
                with open(path, 'rb') as f:
                    reports.append(f.read())
            self.assertEqual(reports, [b'report-a', b'report-b'])

            screenshots = []
            for path in p.screenshots:
                with open(path, 'rb') as f:
                    screenshots.append(f.read())
            self.assertEqual(screenshots, [b'shot-a', b'shot-b'])

    def test_download_archive_path_traversal(self):
        with Processor() as p:
            p._download_gcs = self.fake_download(None, None)
            p._download_http = self.fake_download(
                'https://wpt.fyi/artifact.zip', self.make_zip({
                    '../../wpt_report_1.json': b'traversal-1',
                    '/etc/wpt_report_2.json': b'traversal-2',
                }))

            p.download([], [], ['https://wpt.fyi/artifact.zip'])

            self.assertEqual(len(p.results), 2)
            temp_dir = os.path.realpath(p._temp_dir)
            for path in p.results:
                self.assertEqual(
                    os.path.commonpath([temp_dir, os.path.realpath(path)]),
                    temp_dir)
            self.assertTrue(p.results[0].endswith('/wpt_report_1.json'))
            self.assertTrue(p.results[1].endswith('/etc/wpt_report_2.json'))


class MockProcessorTest(unittest.TestCase):
    @patch('processor.Processor')
    def test_params_plumbing_success(self, MockProcessor):
        # Set up mock context manager to return self.
        mock = MockProcessor.return_value
        mock.__enter__.return_value = mock
        mock.check_existing_run.return_value = False
        mock.results = ['/tmp/wpt_report.json.gz']
        mock.raw_results_url = 'https://wpt.fyi/test/report.json'
        mock.results_url = 'https://wpt.fyi/test'
        mock.test_run_id = 654321

        # NOTE: if you need to change the following params, you probably also
        # want to change api/receiver/api.go.
        params = MultiDict({
            'uploader': 'blade-runner',
            'id': '654321',
            'callback_url': 'https://test.wpt.fyi/api',
            'labels': 'foo,bar',
            'results': 'https://wpt.fyi/wpt_report.json.gz',
            'browser_name': 'Chrome',
            'browser_version': '70',
            'os_name': 'Linux',
            'os_version': '5.0',
            'revision': '21917b36553562d21c14fe086756a57cbe8a381b',
        })
        process_report('12345', params)
        mock.assert_has_calls([
            call.update_status('654321', 'WPTFYI_PROCESSING', None,
                               'https://test.wpt.fyi/api'),
            call.download(
                ['https://wpt.fyi/wpt_report.json.gz'],
                [],
                [],
                last_attempt=False,
                last_missing_attempt=False,
            ),
        ])
        mock.report.update_metadata.assert_called_once_with(
            revision='21917b36553562d21c14fe086756a57cbe8a381b',
            browser_name='Chrome', browser_version='70',
            os_name='Linux', os_version='5.0')
        mock.create_run.assert_called_once_with(
            '654321', 'foo,bar', 'blade-runner', 'https://test.wpt.fyi/api')

    @patch('processor.Processor')
    def test_params_plumbing_error(self, MockProcessor):
        # Set up mock context manager to return self.
        mock = MockProcessor.return_value
        mock.__enter__.return_value = mock
        mock.results = ['/tmp/wpt_report.json.gz']
        mock.load_report.side_effect = wptreport.InvalidJSONError

        params = MultiDict({
            'uploader': 'blade-runner',
            'id': '654321',
            'results': 'https://wpt.fyi/wpt_report.json.gz',
        })
        # Suppress print_exception.
        with patch('traceback.print_exception'):
            process_report('12345', params)
        mock.assert_has_calls([
            call.update_status('654321', 'WPTFYI_PROCESSING', None, None),
            call.download(
                ['https://wpt.fyi/wpt_report.json.gz'],
                [],
                [],
                last_attempt=False,
                last_missing_attempt=False,
            ),
            call.load_report(),
            call.update_status(
                '654321', 'INVALID',
                "Invalid JSON (['https://wpt.fyi/wpt_report.json.gz'])", None),
        ])
        mock.create_run.assert_not_called()

    @patch('processor.Processor')
    def test_params_plumbing_empty(self, MockProcessor):
        # Set up mock context manager to return self.
        mock = MockProcessor.return_value
        mock.__enter__.return_value = mock
        mock.results = []

        params = MultiDict({
            'uploader': 'blade-runner',
            'id': '654321',
        })
        with self.assertLogs():
            process_report('12345', params)
        mock.assert_has_calls([
            call.update_status('654321', 'WPTFYI_PROCESSING', None, None),
            call.download(
                [], [], [], last_attempt=False, last_missing_attempt=False),
            call.update_status('654321', 'EMPTY', None, None),
        ])
        mock.create_run.assert_not_called()

    @patch('processor.Processor')
    def test_params_plumbing_download_error(self, MockProcessor):
        mock = MockProcessor.return_value
        mock.__enter__.return_value = mock
        mock.download.side_effect = ArtifactDownloadError(
            'https://wpt.fyi/wpt_report_2.json.gz',
            'HTTP 500',
            status_code=500,
        )

        params = MultiDict({
            'uploader': 'blade-runner',
            'id': '654321',
            'results': [
                'https://wpt.fyi/wpt_report_1.json.gz',
                'https://wpt.fyi/wpt_report_2.json.gz',
            ],
        })
        with self.assertRaises(ArtifactDownloadError):
            process_report('12345', params)

        mock.update_status.assert_called_once_with(
            '654321', 'WPTFYI_PROCESSING', None, None)
        mock.load_report.assert_not_called()
        mock.create_run.assert_not_called()

    @patch('processor.Processor')
    def test_params_plumbing_missing_error_exhausted(self, MockProcessor):
        for error, expected_msg in (
            (
                ArtifactNotFoundError('https://wpt.fyi/r.json.gz?sig=secret'),
                'Failed to download https://wpt.fyi/r.json.gz: HTTP 404',
            ),
            (
                ArtifactDownloadError(
                    'https://wpt.fyi/r.json.gz?sig=secret',
                    'HTTP 410',
                    status_code=410,
                ),
                'Failed to download https://wpt.fyi/r.json.gz: HTTP 410',
            ),
        ):
            with self.subTest(status_code=error.status_code):
                mock = MockProcessor.return_value
                mock.reset_mock()
                mock.__enter__.return_value = mock
                mock.download.side_effect = error

                params = MultiDict({
                    'uploader': 'blade-runner',
                    'id': '654321',
                    'callback_url': 'https://test.wpt.fyi/api',
                    'results': 'https://wpt.fyi/r.json.gz?sig=secret',
                })
                with self.assertLogs('processor', level='ERROR'):
                    resp = process_report(
                        '12345', params, last_missing_attempt=True)
                self.assertEqual(resp, '')
                mock.update_status.assert_has_calls([
                    call('654321', 'WPTFYI_PROCESSING', None,
                         'https://test.wpt.fyi/api'),
                    call('654321', 'INVALID', expected_msg,
                         'https://test.wpt.fyi/api'),
                ])
                mock.load_report.assert_not_called()
                mock.create_run.assert_not_called()

    @patch('processor.Processor')
    def test_params_plumbing_transient_not_exhausted_at_missing_limit(
        self, MockProcessor
    ):
        for code in (401, 403, 429, 500, None):
            with self.subTest(status_code=code):
                mock = MockProcessor.return_value
                mock.reset_mock()
                mock.__enter__.return_value = mock
                mock.download.side_effect = ArtifactDownloadError(
                    'https://wpt.fyi/r.json.gz', 'transient', status_code=code)

                params = MultiDict({
                    'uploader': 'blade-runner',
                    'id': '654321',
                    'results': 'https://wpt.fyi/r.json.gz',
                })
                with self.assertRaises(ArtifactDownloadError):
                    process_report('12345', params, last_missing_attempt=True)
                mock.update_status.assert_called_once_with(
                    '654321', 'WPTFYI_PROCESSING', None, None)

    @patch('processor.Processor')
    def test_params_plumbing_download_error_last_attempt(self, MockProcessor):
        for error, expected_msg in (
            (
                ArtifactDownloadError(
                    'https://wpt.fyi/r.json.gz', 'HTTP 500', status_code=500),
                'Failed to download https://wpt.fyi/r.json.gz: HTTP 500',
            ),
            (
                ArtifactNotFoundError('https://wpt.fyi/r.json.gz'),
                'Failed to download https://wpt.fyi/r.json.gz: HTTP 404',
            ),
        ):
            with self.subTest(status_code=error.status_code):
                mock = MockProcessor.return_value
                mock.reset_mock()
                mock.__enter__.return_value = mock
                mock.download.side_effect = error

                params = MultiDict({
                    'uploader': 'blade-runner',
                    'id': '654321',
                    'results': 'https://wpt.fyi/r.json.gz',
                })
                with self.assertLogs('processor', level='ERROR'):
                    resp = process_report('12345', params, last_attempt=True)
                self.assertEqual(resp, '')
                mock.update_status.assert_has_calls([
                    call('654321', 'WPTFYI_PROCESSING', None, None),
                    call('654321', 'INVALID', expected_msg, None),
                ])
                mock.load_report.assert_not_called()
                mock.create_run.assert_not_called()

    @patch('processor.Processor')
    def test_params_plumbing_duplicate(self, MockProcessor):
        # Set up mock context manager to return self.
        mock = MockProcessor.return_value
        mock.__enter__.return_value = mock
        mock.check_existing_run.return_value = True
        mock.results = ['/tmp/wpt_report.json.gz']
        mock.raw_results_url = 'https://wpt.fyi/test/report.json'

        params = MultiDict({
            'uploader': 'blade-runner',
            'id': '654321',
            'results': 'https://wpt.fyi/wpt_report.json.gz',
        })
        with self.assertLogs():
            process_report('12345', params)
        mock.update_status.assert_has_calls([
            call('654321', 'WPTFYI_PROCESSING', None, None),
            call('654321', 'DUPLICATE', None, None),
        ])
        mock.create_run.assert_not_called()


class ProcessorDownloadServerTest(unittest.TestCase):
    """This class tests behaviours of Processor related to downloading
    artifacts (e.g. JSON reports) from an external server. test_server is used
    to emulate the success and failure modes of an external server.
    """
    def setUp(self):
        self.server, self.url = test_util.start_server(False)

    def tearDown(self):
        self.server.terminate()
        self.server.wait()

    def test_download_single(self):
        with Processor() as p:
            # The endpoint returns "Hello, world!".
            path = p._download_single(self.url + '/download/test.txt')
            self.assertTrue(path.endswith('.txt'))
            with open(path, 'rb') as f:
                self.assertEqual(f.read(), b'Hello, world!')

    @patch('processor.time.sleep')
    def test_download(self, _sleep):
        with Processor() as p:
            url_404 = self.url + '/404'
            with self.assertLogs('processor', level='ERROR') as lm:
                p.download(
                    [self.url + '/download/test.txt'],
                    [url_404],
                    [])
            self.assertEqual(len(p.results), 1)
            self.assertTrue(p.results[0].endswith('.txt'))
            self.assertEqual(len(p.screenshots), 0)
            self.assertListEqual(
                lm.output,
                ['ERROR:processor:Failed to download ' + url_404
                 + ': HTTP 404'])

    @patch('processor.time.sleep')
    def test_download_http_not_found(self, _sleep):
        with Processor() as p:
            with self.assertRaises(ArtifactNotFoundError):
                p._download_http(self.url + '/404')

    @patch('processor.time.sleep')
    def test_download_http_gone(self, _sleep):
        with Processor() as p:
            with self.assertRaises(ArtifactDownloadError) as cm:
                p._download_http(self.url + '/status/410')
            self.assertNotIsInstance(cm.exception, ArtifactNotFoundError)
            self.assertEqual(cm.exception.status_code, 410)
            self.assertTrue(cm.exception.is_missing)

    @patch('processor.time.sleep')
    def test_download_http_server_error(self, _sleep):
        with Processor() as p:
            with self.assertRaises(ArtifactDownloadError) as cm:
                p._download_http(self.url + '/status/500')
            self.assertNotIsInstance(cm.exception, ArtifactNotFoundError)
            self.assertEqual(cm.exception.status_code, 500)
            self.assertFalse(cm.exception.is_missing)

    @patch('processor.time.sleep')
    def test_download_http_redirect_error_sanitized(self, _sleep):
        with Processor() as p:
            with self.assertRaises(ArtifactDownloadError) as cm:
                p._download_http(self.url + '/redirect-error?sig=origsecret')
            self.assertEqual(cm.exception.status_code, 403)
            self.assertFalse(cm.exception.is_missing)
            self.assertNotIn('origsecret', str(cm.exception))
            self.assertNotIn('redirectsecret', str(cm.exception))
            self.assertNotIn('origsecret', cm.exception.uri)
            self.assertNotIn('redirectsecret', cm.exception.uri)
            self.assertEqual(
                str(cm.exception),
                f'Failed to download {self.url}/redirect-error: HTTP 403',
            )

    @patch('processor.time.sleep')
    def test_download_http_timeout(self, _sleep):
        with Processor() as p:
            p.TIMEOUT_WAIT = 0.1  # to speed up tests
            with self.assertRaises(ArtifactDownloadError) as cm:
                p._download_http(self.url + '/slow')
            self.assertNotIsInstance(cm.exception, ArtifactNotFoundError)
            self.assertIsNone(cm.exception.status_code)
            self.assertFalse(cm.exception.is_missing)
            self.assertEqual(
                str(cm.exception),
                f'Failed to download {self.url}/slow: ReadTimeout',
            )

    @patch('processor.time.sleep')
    @patch('processor.Processor.update_status')
    def test_process_partial_download(self, update_status, _sleep):
        # Regression test for #4043 and #5157: a run with missing archives
        # should neither be published nor marked as empty.
        params = MultiDict({
            'uploader': 'blade-runner',
            'id': '654321',
            'archives': [
                self.url + '/download/attachment',
                self.url + '/404?sig=secret',
            ],
        })
        with self.assertRaises(ArtifactDownloadError):
            process_report('12345', params)
        update_status.assert_called_once_with(
            '654321', 'WPTFYI_PROCESSING', None, None)

        update_status.reset_mock()
        with self.assertLogs('processor', level='ERROR'):
            resp = process_report('12345', params, last_missing_attempt=True)
        self.assertEqual(resp, '')
        update_status.assert_has_calls([
            call('654321', 'WPTFYI_PROCESSING', None, None),
            call(
                '654321',
                'INVALID',
                f'Failed to download {self.url}/404: HTTP 404',
                None,
            ),
        ])

    def test_download_content_disposition(self):
        with Processor() as p:
            # The response of this endpoint sets Content-Disposition with
            # artifact_test.zip as the filename.
            path = p._download_single(self.url + '/download/attachment')
            self.assertTrue(path.endswith('.zip'))


class ProcessorAPIServerTest(unittest.TestCase):
    """This class tests API calls from Processor to webapp (e.g.
    /api/results/create, /api/status). test_server is used to emulate webapp
    and verify credentials and payloads.
    """
    def setUp(self):
        self.server, self.url = test_util.start_server(True)

    def tearDown(self):
        if self.server.poll() is None:
            self.server.kill()

    def test_update_status(self):
        with Processor() as p:
            p._auth = AUTH_CREDENTIALS
            p.report.update_metadata(
                browser_name='Chrome',
                browser_version='70',
                os_name='Linux',
                os_version='5.0',
                revision='21917b36553562d21c14fe086756a57cbe8a381b')
            p.update_status(
                run_id='12345', stage='INVALID',
                error='Sample error', callback_url=self.url)
        self.server.terminate()
        _, err = self.server.communicate()
        response = json.loads(err)
        self.assertDictEqual(response, {
            'id': 12345, 'stage': 'INVALID', 'error': 'Sample error',
            'browser_name': 'Chrome', 'browser_version': '70',
            'os_name': 'Linux', 'os_version': '5.0',
            'full_revision_hash': '21917b36553562d21c14fe086756a57cbe8a381b',
        })

    def test_create_run(self):
        api = self.url + '/api/results/create'
        with Processor() as p:
            p._auth = AUTH_CREDENTIALS
            p.report.update_metadata(
                browser_name='chrome',
                browser_version='70',
                os_name='Linux',
                revision='21917b36553562d21c14fe086756a57cbe8a381b')
            p.create_run('12345', '', 'blade-runner', callback_url=api)
            # p.test_run_id is set based on the response from the API, which in
            # turn is set according to the request. Hence this verifies that we
            # pass the run ID to the API correctly.
            self.assertEqual(p.test_run_id, 12345)
        self.server.terminate()
        # This is needed to close the stdio pipes.
        self.server.communicate()
