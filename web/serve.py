import functools
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import threading
import webbrowser


if __name__ == "__main__":
    bundle = Path(__file__).resolve().parent
    url = "http://127.0.0.1:8765/"
    handler = functools.partial(SimpleHTTPRequestHandler, directory=str(bundle))
    try:
        server = ThreadingHTTPServer(("127.0.0.1", 8765), handler)
    except OSError:
        print(f"Port 8765 is already in use. If AgainROM is running, open {url}")
        raise SystemExit(1)
    print(f"AgainROM Web: {url}")
    print("Press Ctrl+C to stop the server.")
    threading.Thread(target=webbrowser.open, args=(url,), daemon=True).start()
    try:
        with server:
            server.serve_forever()
    except KeyboardInterrupt:
        pass
