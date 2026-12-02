# Copyright 2026 The WPT Dashboard Project. All rights reserved.
# Use of this source code is governed by a BSD-style license that can be
# found in the LICENSE file.

import os
import pickle
import shutil
import tempfile
import time
import unittest
from unittest import mock

from google.api_core import exceptions
from google.auth.credentials import AnonymousCredentials

import gcs_upload


class ListUploadsTest(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp = tempfile.mkdtemp()
        self.results = os.path.join(self.tmp, 'chrome-160.0-linux-abc')
        for rel in ('a.html', 'dir/b.html', 'dir/sub/c.svg',
                    'websockets/d.html?wss'):
            path = os.path.join(self.results, rel)
            os.makedirs(os.path.dirname(path), exist_ok=True)
            with open(path, 'wb') as f:
                f.write(b'x')

    def tearDown(self) -> None:
        shutil.rmtree(self.tmp)

    def test_object_names_include_the_directory(self) -> None:
        # Like `gsutil cp -r dir gs://wptd/SHA` when gs://wptd/SHA exists.
        uploads = gcs_upload.list_uploads(self.results, 'gs://wptd/0123456789')
        names = sorted(name for _, name in uploads)
        self.assertEqual(names, [
            '0123456789/chrome-160.0-linux-abc/a.html',
            '0123456789/chrome-160.0-linux-abc/dir/b.html',
            '0123456789/chrome-160.0-linux-abc/dir/sub/c.svg',
            '0123456789/chrome-160.0-linux-abc/websockets/d.html?wss',
        ])
        for path, name in uploads:
            self.assertTrue(os.path.isfile(path))
            self.assertTrue(path.endswith(name.split('/', 2)[2]))

    def test_trailing_slashes_and_bucket_root(self) -> None:
        uploads = gcs_upload.list_uploads(self.results + '/', 'gs://wptd/')
        names = sorted(name for _, name in uploads)
        self.assertEqual(names[0], 'chrome-160.0-linux-abc/a.html')

    def test_empty_directory(self) -> None:
        empty = os.path.join(self.tmp, 'empty')
        os.mkdir(empty)
        self.assertEqual(gcs_upload.list_uploads(empty, 'gs://wptd/x'), [])
        self.assertEqual(gcs_upload.upload_directory(empty, 'gs://wptd/x'), 0)

    def test_rejects_non_gs_urls(self) -> None:
        with self.assertRaises(AssertionError):
            gcs_upload.list_uploads(self.results, '/local/path')


class ContentTypeTest(unittest.TestCase):
    def test_guesses_like_gsutil(self) -> None:
        self.assertEqual(gcs_upload.content_type('a/b.html'), 'text/html')
        self.assertEqual(gcs_upload.content_type('a/b.svg'), 'image/svg+xml')
        self.assertEqual(gcs_upload.content_type('a/b.unknownext'),
                         'application/octet-stream')
        self.assertEqual(gcs_upload.content_type('a/b.html?wss'),
                         'application/octet-stream')


class WorkerSetupTest(unittest.TestCase):
    def test_worker_client_gets_a_larger_connection_pool(self) -> None:
        # Catches a google-cloud-storage upgrade that changes the client's
        # session, which _init_worker mounts a bigger connection pool on.
        os.environ.setdefault('GOOGLE_CLOUD_PROJECT', 'test-project')
        gcs_upload._init_worker('a-bucket', 24, AnonymousCredentials())
        bucket = gcs_upload._worker_bucket
        assert bucket is not None
        self.assertEqual(bucket.name, 'a-bucket')
        adapter = bucket.client._http.get_adapter('https://example.com')
        self.assertEqual(adapter._pool_maxsize, 24)

    def test_uploads_retry_for_longer_than_the_default(self) -> None:
        self.assertEqual(gcs_upload.UPLOAD_RETRY.timeout, 600.0)


class UploadChunkTest(unittest.TestCase):
    def test_failure_names_the_object_and_survives_pickling(self) -> None:
        # Running out of retries raises a RetryError, which can't be unpickled
        # in the parent process; the worker must raise something that can.
        retry_error = exceptions.RetryError(
            'Timeout of 600.0s exceeded',
            exceptions.ServiceUnavailable('Slow down'))
        chunk = [('/tmp/a.html', 'sha/run/a.html')]
        with mock.patch.object(gcs_upload, '_upload_one',
                               side_effect=retry_error):
            with self.assertRaises(gcs_upload.UploadError) as cm:
                gcs_upload._upload_chunk(chunk, 1, 'gzip')
        self.assertIs(cm.exception.__cause__, retry_error)
        message = str(pickle.loads(pickle.dumps(cm.exception)))
        self.assertIn('sha/run/a.html', message)
        self.assertIn('Timeout of 600.0s exceeded', message)
        self.assertIn('Slow down', message)

    def test_failure_stops_the_remaining_uploads(self) -> None:
        chunk = [('/tmp/%d.html' % i, 'sha/run/%d.html' % i)
                 for i in range(10)]

        def upload_one(path: str, name: str, encoding: str) -> None:
            if path == '/tmp/0.html':
                raise OSError('No such file')
            # Keep the thread busy while the failure is being handled.
            time.sleep(0.2)

        with mock.patch.object(gcs_upload, '_upload_one',
                               side_effect=upload_one) as upload:
            with self.assertRaises(gcs_upload.UploadError):
                gcs_upload._upload_chunk(chunk, 1, None)
        # The thread started at most one more upload before the rest were
        # cancelled.
        self.assertLessEqual(upload.call_count, 2)

    def test_returns_the_number_of_files(self) -> None:
        chunk = [('/tmp/%d.html' % i, 'sha/run/%d.html' % i)
                 for i in range(5)]
        with mock.patch.object(gcs_upload, '_upload_one') as upload:
            self.assertEqual(gcs_upload._upload_chunk(chunk, 2, 'gzip'), 5)
        upload.assert_any_call('/tmp/3.html', 'sha/run/3.html', 'gzip')
        self.assertEqual(upload.call_count, 5)


if __name__ == '__main__':
    unittest.main()
