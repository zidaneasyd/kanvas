"""Jalankan dengan python3 server.py atau python3 server.py 9000."""
import argparse
import json
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from mimetypes import guess_type
from pathlib import Path
from urllib.parse import unquote, urlsplit

ROOT = Path(__file__).resolve().parent
TYPES = {".html", ".css", ".js", ".mjs", ".json", ".svg", ".png", ".jpg",
         ".jpeg", ".webp", ".gif", ".ico", ".woff", ".woff2", ".webm", ".mp3"}
SKIP = {"node_modules", "venv"}


def allowed(path):
    return (path.suffix.lower() in TYPES and
            all(not part.startswith(".") and part not in SKIP
                for part in path.relative_to(ROOT).parts))


def version(folder=ROOT):
    result = []
    for path in sorted(folder.iterdir()):
        if path.name.startswith(".") or path.name in SKIP or path.is_symlink():
            continue
        if path.is_dir() and not (path / ".git").exists() and not path.name.endswith(".git"):
            result.extend(version(path))
        elif allowed(path):
            stat = path.stat()
            result.append([path.relative_to(ROOT).as_posix(), stat.st_mtime_ns, stat.st_size])
    return result


RELOAD = """
<script>
(() => {
  const initial = document.currentScript.dataset.version;
  async function check() {
    try {
      const response = await fetch('/__version', {cache: 'no-store'});
      if (response.ok && await response.text() !== initial) {
        location.reload();
        return;
      }
    } catch {}
    setTimeout(check, 700);
  }
  setTimeout(check, 700);
})();
</script>
"""


def stamp():
    import hashlib
    return hashlib.sha256(json.dumps(version()).encode()).hexdigest()


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        try:
            url = unquote(urlsplit(self.path).path)
            if url == "/__version":
                return self.reply(stamp().encode(), "text/plain")
            path = (ROOT / (url.lstrip("/") or "index.html")).resolve()
            if not path.is_relative_to(ROOT) or not allowed(path) or not path.is_file():
                return self.send_error(404)
            if path.suffix.lower() == ".html":
                token = stamp()
                html = path.read_text(encoding="utf-8")
                script = RELOAD.replace("<script>", f'<script data-version="{token}">')
                pos = html.lower().rfind("</body>")
                html = html + script if pos < 0 else html[:pos] + script + html[pos:]
                return self.reply(html.encode(), "text/html; charset=utf-8")
            self.reply(path.read_bytes(), guess_type(path.name)[0] or "application/octet-stream")
        except (ValueError, OSError):
            self.send_error(404)

    def reply(self, data, mime):
        self.send_response(200)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(data)

    def log_request(self, *args):
        if self.path != "/__version":
            super().log_request(*args)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("port", nargs="?", type=int, default=8000)
    with ThreadingHTTPServer(("127.0.0.1", parser.parse_args().port), Handler) as server:
        print(f"Buka http://127.0.0.1:{server.server_port}/ • Ctrl+C untuk berhenti", flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
