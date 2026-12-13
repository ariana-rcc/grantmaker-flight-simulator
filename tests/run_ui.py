"""Browser tests for app/index.html, in headless Chrome, in real time.

Usage:  python3 tests/run_ui.py [name filter]

Serves the repository on 127.0.0.1 (a free port), opens tests/ui_test.html in headless Chrome,
waits for the page to post its PASS / FAIL lines back, prints them and exits 1 on any failure.
"""
import functools
import http.server
import shutil
import subprocess
import sys
import tempfile
import threading
import urllib.parse
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
result, done = [], threading.Event()


class Handler(http.server.SimpleHTTPRequestHandler):
    def do_POST(self):
        if self.path == "/__result":
            result.append(self.rfile.read(int(self.headers["Content-Length"])).decode())
            self.send_response(204); self.end_headers(); done.set()
        else:
            self.send_error(404)

    def log_message(self, *args):
        pass


def main():
    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Handler, directory=str(ROOT)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    only = urllib.parse.quote(sys.argv[1] if len(sys.argv) > 1 else "")
    url = f"http://127.0.0.1:{server.server_address[1]}/tests/ui_test.html?only={only}&post=1"
    profile = tempfile.mkdtemp()
    chrome = subprocess.Popen([CHROME, "--headless=new", "--disable-gpu", "--no-first-run", f"--user-data-dir={profile}",
                               "--window-size=1400,1000", url], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        finished = done.wait(600)
    finally:
        chrome.kill(); chrome.wait(); server.shutdown(); shutil.rmtree(profile, ignore_errors=True)
    if not finished:
        print("timed out: the test page never reported back"); return 1
    print(result[0], end="")
    return 0 if result[0].rstrip().endswith(" 0 failed") else 1


if __name__ == "__main__":
    sys.exit(main())
