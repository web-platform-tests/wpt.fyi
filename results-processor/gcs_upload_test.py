# Copyright 2026 The WPT Dashboard Project. All rights reserved.
# Use of this source code is governed by a BSD-style license that can be
# found in the LICENSE file.

import os
import shutil
import tempfile
import unittest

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


if __name__ == '__main__':
    unittest.main()
