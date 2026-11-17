"""Loopback-only Playwright static fixture server; not packaged with Lumora.
Python 3.14 defaults to backlog=5, causing Windows concurrent script refusals.
"""
from functools import partial
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
import argparse, json

parser = argparse.ArgumentParser()
parser.add_argument('--port', type=int, required=True)
parser.add_argument('--backlog', type=int, default=128)
args = parser.parse_args()
class TestServer(ThreadingHTTPServer):
    request_queue_size = args.backlog
    daemon_threads = True
handler = partial(SimpleHTTPRequestHandler, directory=str(Path(__file__).resolve().parent.parent / 'prototype'))
with TestServer(('127.0.0.1', args.port), handler) as server:
    print(json.dumps({'host':'127.0.0.1','port':args.port,'backlog':server.request_queue_size}), flush=True)
    server.serve_forever()
