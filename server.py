#!/usr/bin/env python3
"""Local ShortsForge server with optional FFmpeg WebM -> MP4 conversion."""
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import shutil
import subprocess
import tempfile
import os
import ipaddress

ROOT = Path(__file__).resolve().parent
MAX_UPLOAD = 220 * 1024 * 1024


def is_loopback_client(address):
    """Allow expensive FFmpeg conversion only from this device."""
    try:
        host = address[0].split('%', 1)[0]
        return ipaddress.ip_address(host).is_loopback
    except (IndexError, ValueError, AttributeError):
        return False


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def do_POST(self):
        if self.path.rstrip('/') != '/convert':
            self.send_error(404, 'Unknown endpoint')
            return
        if not is_loopback_client(self.client_address):
            self.send_error(403, 'Remote FFmpeg conversion is disabled; use a local ShortsForge install')
            return
        ffmpeg = shutil.which('ffmpeg')
        if not ffmpeg:
            self.send_error(501, 'FFmpeg is not installed on this computer')
            return
        try:
            length = int(self.headers.get('Content-Length', '0'))
        except ValueError:
            self.send_error(400, 'Invalid content length')
            return
        if length <= 0 or length > MAX_UPLOAD:
            self.send_error(413, 'Upload must be between 1 byte and 220 MB')
            return
        content_type = self.headers.get('Content-Type', '')
        if not content_type.startswith(('video/webm', 'video/mp4')):
            self.send_error(415, 'Only a rendered video file can be converted')
            return
        with tempfile.TemporaryDirectory(prefix='shortsforge-') as folder:
            source = Path(folder) / 'input.webm'
            output = Path(folder) / 'output.mp4'
            remaining = length
            with source.open('wb') as handle:
                while remaining:
                    chunk = self.rfile.read(min(1024 * 1024, remaining))
                    if not chunk:
                        self.send_error(400, 'Incomplete video upload')
                        return
                    handle.write(chunk)
                    remaining -= len(chunk)
            command = [ffmpeg, '-hide_banner', '-loglevel', 'error', '-y', '-i', str(source),
                       '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '21',
                       '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '128k',
                       '-movflags', '+faststart', str(output)]
            try:
                result = subprocess.run(command, capture_output=True, timeout=180, check=False)
            except subprocess.TimeoutExpired:
                self.send_error(504, 'FFmpeg conversion timed out')
                return
            if result.returncode != 0 or not output.exists():
                message = result.stderr.decode('utf-8', errors='replace')[-500:]
                self.send_error(500, f'FFmpeg conversion failed: {message}')
                return
            data = output.read_bytes()
        self.send_response(200)
        self.send_header('Content-Type', 'video/mp4')
        self.send_header('Content-Length', str(len(data)))
        self.send_header('Content-Disposition', 'attachment; filename="shortsforge-export.mp4"')
        self.send_header('Cache-Control', 'no-store')
        self.end_headers()
        self.wfile.write(data)

    def log_message(self, format, *args):
        print(f'[ShortsForge] {self.address_string()} - {format % args}')


if __name__ == '__main__':
    port = int(os.environ.get('PORT', '8000'))
    server = ThreadingHTTPServer(('0.0.0.0', port), Handler)
    print(f'ShortsForge is running at http://localhost:{port}')
    print('Open the URL above in your browser. Press Ctrl+C to stop.')
    server.serve_forever()
