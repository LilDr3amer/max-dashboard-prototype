"""Run a local, loopback-only dashboard preview using Python's standard library."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Timer
import sys
import webbrowser

ROOT = Path(__file__).resolve().parent
FRONTEND = ROOT / "frontend"
DATA_FILES = ("max.json", "ub-cok.json", "pos.json")


def create_server(frontend=FRONTEND):
    handler = partial(SimpleHTTPRequestHandler, directory=str(frontend))
    # Prefer a familiar port; let the OS choose an unused port when needed.
    try:
        return ThreadingHTTPServer(("127.0.0.1", 8000), handler)
    except OSError:
        return ThreadingHTTPServer(("127.0.0.1", 0), handler)


def open_browser(url):
    try:
        if not webbrowser.open(url):
            print("Open the URL above in your browser.", flush=True)
    except Exception:
        print("Open the URL above in your browser.", flush=True)


def main():
    if sys.version_info < (3, 10):
        print("Python 3.10 or newer is required.")
        return 1
    if not (FRONTEND / "index.html").is_file():
        print("Missing frontend/index.html. Extract the whole archive first.")
        return 1
    missing = [name for name in DATA_FILES if not (FRONTEND / "data" / name).is_file()]
    if missing:
        print("Warning: missing local data: " + ", ".join(missing))
    try:
        with create_server() as server:
            url = f"http://127.0.0.1:{server.server_port}/"
            print("IMC Statistics — local dashboard", flush=True)
            print("Open: " + url, flush=True)
            print("Keep this window open. To stop: Ctrl+C or close the window.", flush=True)
            opener = Timer(0.2, open_browser, args=(url,))
            opener.daemon = True
            opener.start()
            try:
                server.serve_forever()
            except KeyboardInterrupt:
                print("\nDashboard stopped.")
            finally:
                opener.cancel()
    except OSError as exc:
        print(f"Could not start the local server: {exc}")
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
