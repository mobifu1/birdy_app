# -*- coding: utf-8 -*-
"""
Startet einen lokalen Entwicklungs-Webserver für Birdy auf http://localhost:8080
"""

import http.server
import os
import socketserver
import webbrowser

PORT = 8080
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


class BirdyHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()


if __name__ == "__main__":
    BirdyHandler.extensions_map.update({
        ".webmanifest": "application/manifest+json",
        ".js": "application/javascript; charset=utf-8",
        ".json": "application/json; charset=utf-8",
        ".svg": "image/svg+xml",
    })
    url = f"http://localhost:{PORT}"
    print(f"Birdy laeuft lokal unter: {url}")
    print("Beenden mit Strg+C.")
    try:
        webbrowser.open(url)
    except Exception:
        pass
    with socketserver.TCPServer(("", PORT), BirdyHandler) as httpd:
        httpd.serve_forever()
