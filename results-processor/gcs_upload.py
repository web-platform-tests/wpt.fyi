# Copyright 2026 The WPT Dashboard Project. All rights reserved.
# Use of this source code is governed by a BSD-style license that can be
# found in the LICENSE file.

"""Uploads a directory tree to Cloud Storage in-process.

Uploading a run's split results means writing over a hundred thousand small
files. `gsutil -m cp -r` spends most of its time on per-file and per-connection
overhead. This uploads the files from a few worker processes, each with a pool
of threads that share one client and reuse its HTTPS connections, and sets
the same object metadata that `gsutil cp` sets.
"""

import concurrent.futures
import logging
import mimetypes
import multiprocessing
import os
import posixpath
import re
from typing import List, Optional, Sequence, Tuple

import requests.adapters
from google.auth.credentials import Credentials  # type: ignore[import-untyped]
from google.cloud import storage  # type: ignore[attr-defined]
from google.cloud.storage.retry import (  # type: ignore[import-untyped]
    DEFAULT_RETRY,
)

_log = logging.getLogger(__name__)

# 4 processes with 16 threads each upload a run's split results about 14 times
# as fast as `gsutil -m cp -r` with less CPU. More threads were faster still in
# benchmarks, but this keeps the jump in the bucket's write rate moderate while
# Cloud Storage scales up for it.
DEFAULT_PROCESSES = 4
DEFAULT_THREADS = 16

# Cloud Storage may answer with 429 or 503 while it scales up for a higher
# write rate. Keep retrying each object for up to 10 minutes (the default is 2)
# so that a slowdown doesn't fail the whole task.
UPLOAD_RETRY = DEFAULT_RETRY.with_timeout(600.0)

# Set by _init_worker in each worker process.
_worker_bucket: Optional[storage.Bucket] = None


def _split_gs_url(gs_url: str) -> Tuple[str, str]:
    """Splits gs://bucket/prefix into (bucket, prefix)."""
    match = re.match(r'gs://([^/]+)/?(.*)$', gs_url)
    assert match, 'Not a gs:// URL: %s' % gs_url
    return match.group(1), match.group(2).rstrip('/')


def content_type(path: str) -> str:
    """Returns the Content-Type that `gsutil cp` sets for a file name."""
    guessed, _ = mimetypes.guess_type(path)
    return guessed or 'application/octet-stream'


def list_uploads(local_dir: str, gs_url: str) -> List[Tuple[str, str]]:
    """Lists (local path, object name) pairs for uploading a directory.

    Like `gsutil cp -r local_dir gs://bucket/prefix` when the prefix exists,
    the directory itself becomes part of each object name:
    local_dir/a/b.html -> prefix/<basename(local_dir)>/a/b.html.
    """
    _, prefix = _split_gs_url(gs_url)
    local_dir = os.path.normpath(local_dir)
    base = posixpath.join(prefix, os.path.basename(local_dir)).lstrip('/')
    uploads = []
    for root, _, files in os.walk(local_dir):
        for name in files:
            path = os.path.join(root, name)
            rel = os.path.relpath(path, local_dir).replace(os.sep, '/')
            uploads.append((path, posixpath.join(base, rel)))
    return uploads


def _init_worker(bucket_name: str, threads: int,
                 credentials: Optional[Credentials]) -> None:
    global _worker_bucket
    client = storage.Client(credentials=credentials)
    # Let every thread keep its own connection open. The client's session is
    # a requests.Session; its default pool keeps only 10 connections per host.
    adapter = requests.adapters.HTTPAdapter(
        pool_connections=threads, pool_maxsize=threads)
    client._http.mount('https://', adapter)
    _worker_bucket = client.bucket(bucket_name)


def _upload_one(path: str, name: str, content_encoding: Optional[str]) -> None:
    assert _worker_bucket is not None
    blob = _worker_bucket.blob(name)
    if content_encoding:
        blob.content_encoding = content_encoding
    # Uploads aren't retried by default; these overwrite an object with the
    # same content, so retrying them is safe.
    blob.upload_from_filename(
        path, content_type=content_type(path), retry=UPLOAD_RETRY)


class UploadError(Exception):
    """An object failed to upload.

    Raised in a worker process instead of the original exception, which isn't
    always picklable: google.api_core's RetryError (raised when an upload runs
    out of retries) can't be unpickled in the parent, which would then only
    report a BrokenProcessPool. The original exception and its traceback are
    kept in the worker's traceback that the parent re-raises.
    """


def _upload_chunk(chunk: Sequence[Tuple[str, str]], threads: int,
                  content_encoding: Optional[str]) -> int:
    with concurrent.futures.ThreadPoolExecutor(max_workers=threads) as pool:
        futures = {pool.submit(_upload_one, path, name, content_encoding): name
                   for path, name in chunk}
        for future in concurrent.futures.as_completed(futures):
            try:
                future.result()
            except Exception as e:
                # Don't start the rest of the chunk's uploads; the task fails
                # (and is retried) anyway. Uploads in progress still finish.
                pool.shutdown(wait=False, cancel_futures=True)
                # RetryError keeps the last error it retried in .cause.
                cause = getattr(e, 'cause', None)
                raise UploadError('Failed to upload %s: %r%s' % (
                    futures[future], e,
                    ' (last error: %r)' % cause if cause else '')) from e
    return len(chunk)


def upload_directory(local_dir: str, gs_url: str,
                     content_encoding: Optional[str] = None,
                     processes: int = DEFAULT_PROCESSES,
                     threads: int = DEFAULT_THREADS,
                     credentials: Optional[Credentials] = None) -> int:
    """Uploads local_dir recursively to gs_url, like `gsutil -m cp -r`.

    Args:
        local_dir: The directory to upload.
        gs_url: gs://bucket/prefix; objects are named
            prefix/<basename(local_dir)>/<relative path>.
        content_encoding: Content-Encoding to set on every object, if any.
        processes: The number of worker processes.
        threads: The number of upload threads in each process.
        credentials: Credentials to use instead of the default ones.

    Returns:
        The number of files uploaded.
    """
    bucket_name, _ = _split_gs_url(gs_url)
    uploads = list_uploads(local_dir, gs_url)
    if not uploads:
        return 0
    processes = max(1, min(processes, len(uploads)))
    # Interleave the files so that each process gets a similar mix.
    chunks = [uploads[i::processes] for i in range(processes)]
    ctx = multiprocessing.get_context('spawn')
    with concurrent.futures.ProcessPoolExecutor(
            max_workers=processes, mp_context=ctx,
            initializer=_init_worker,
            initargs=(bucket_name, threads, credentials)) as pool:
        uploaded = sum(pool.map(_upload_chunk, chunks,
                                [threads] * len(chunks),
                                [content_encoding] * len(chunks)))
    _log.info('Uploaded %d files to %s', uploaded, gs_url)
    return uploaded
