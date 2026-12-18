import http.client
import threading
import unittest
from http.server import ThreadingHTTPServer

from server import Handler, is_loopback_client


class LocalServerTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = ThreadingHTTPServer(('127.0.0.1', 0), Handler)
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()
        cls.port = cls.server.server_address[1]

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()
        cls.thread.join(timeout=2)

    def request(self, method, path, body=None, headers=None):
        connection = http.client.HTTPConnection('127.0.0.1', self.port, timeout=5)
        connection.request(method, path, body=body, headers=headers or {})
        response = connection.getresponse()
        result = response.status, response.read(), response.getheader('Content-Type')
        connection.close()
        return result

    def test_ffmpeg_conversion_is_local_only(self):
        self.assertTrue(is_loopback_client(('127.0.0.1', 12345)))
        self.assertTrue(is_loopback_client(('::1', 12345)))
        self.assertFalse(is_loopback_client(('203.0.113.10', 12345)))
        self.assertFalse(is_loopback_client(('invalid', 12345)))

    def test_serves_the_application_shell(self):
        status, body, content_type = self.request('GET', '/')
        self.assertEqual(status, 200)
        self.assertIn(b'ShortsForge', body)
        self.assertIn('text/html', content_type)

    def test_serves_the_application_module(self):
        status, body, content_type = self.request('GET', '/app.js')
        self.assertEqual(status, 200)
        self.assertIn(b'renderVideo', body)
        self.assertIn('javascript', content_type)

    def test_rejects_unknown_post_routes(self):
        status, _, _ = self.request('POST', '/unexpected', body=b'test')
        self.assertEqual(status, 404)

    def test_mp4_helper_rejects_non_video_uploads(self):
        status, _, _ = self.request('POST', '/convert', body=b'not a video', headers={
            'Content-Type': 'text/plain', 'Content-Length': '11'
        })
        self.assertIn(status, (415, 501))


if __name__ == '__main__':
    unittest.main()
