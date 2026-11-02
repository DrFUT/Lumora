"""Run the same libmpv probe through a local HTTP server that implements Range."""
import os, re, threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

source = os.environ.get('LUMORA_P0_MEDIA')
if not source or not Path(source).is_file(): raise SystemExit('LUMORA_P0_MEDIA must be a local file')
size = Path(source).stat().st_size

class Handler(BaseHTTPRequestHandler):
    def log_message(self, *_): pass
    def do_HEAD(self): self.serve(False)
    def do_GET(self): self.serve(True)
    def serve(self, body):
        start, end = 0, size - 1
        match = re.fullmatch(r'bytes=(\d+)-(\d*)', self.headers.get('Range', ''))
        if match:
            start, end = int(match.group(1)), int(match.group(2) or size - 1)
            end = min(end, size - 1)
        if start > end or start >= size: self.send_error(416); return
        self.send_response(206 if match else 200)
        self.send_header('Accept-Ranges', 'bytes'); self.send_header('Content-Type', 'video/mp4'); self.send_header('Content-Length', end-start+1)
        if match: self.send_header('Content-Range', f'bytes {start}-{end}/{size}')
        self.end_headers()
        if body:
            try:
                with open(source, 'rb') as f:
                    f.seek(start); remain = end-start+1
                    while remain:
                        chunk = f.read(min(remain, 1024*1024))
                        if not chunk: break
                        self.wfile.write(chunk); remain -= len(chunk)
            except OSError:
                # mpv may close a speculative range request after metadata is known.
                pass

server = ThreadingHTTPServer(('127.0.0.1', 0), Handler)
threading.Thread(target=server.serve_forever, daemon=True).start()
os.environ['LUMORA_P0_MEDIA'] = f'http://127.0.0.1:{server.server_address[1]}/media.mp4'
try:
    from mpv_probe import main
    raise SystemExit(main())
finally:
    server.shutdown(); server.server_close()
