#!/usr/bin/env python3
"""Zero-dependency static server for 2027 Command Center (local & home Wi-Fi)."""

import argparse
import functools
import http.server
import pathlib
import socket
import sys

ROOT_DIR = pathlib.Path(__file__).resolve().parent


def detect_lan_ip() -> str:
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as sock:
            sock.connect(("8.8.8.8", 80))
            return sock.getsockname()[0]
    except OSError:
        return "127.0.0.1"


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        ".webmanifest": "application/manifest+json",
        ".js": "application/javascript; charset=utf-8",
        ".mjs": "application/javascript; charset=utf-8",
        ".css": "text/css; charset=utf-8",
        ".svg": "image/svg+xml",
    }

    def end_headers(self) -> None:
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description="Serve 2027 Command Center")
    parser.add_argument("--host", default="127.0.0.1", help="Bind host (0.0.0.0 for home Wi-Fi)")
    parser.add_argument("--port", type=int, default=8027, help="Port to bind")
    args = parser.parse_args(argv)

    handler = functools.partial(QuietHandler, directory=str(ROOT_DIR))
    server = http.server.ThreadingHTTPServer((args.host, args.port), handler)

    if args.host == "0.0.0.0":
        lan_ip = detect_lan_ip()
        print(f"2027 Command Center listening on:")
        print(f"  This Mac:   http://127.0.0.1:{args.port}/")
        print(f"  Home Wi-Fi: http://{lan_ip}:{args.port}/", flush=True)
    else:
        print(f"2027 Command Center listening on http://{args.host}:{args.port}/", flush=True)

    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
    return 0


if __name__ == "__main__":
    sys.exit(main())
