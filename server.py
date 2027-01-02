"""Jalankan dengan python3 server.py atau python3 server.py 9000."""
import argparse
from contextlib import redirect_stdout, redirect_stderr
import hashlib
import json
import os
import re
import secrets
import shutil
import subprocess
import sys
import tempfile
import time
import webbrowser
from threading import Lock, Thread
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from mimetypes import guess_type
from pathlib import Path
from urllib.parse import unquote, urlsplit

ROOT = Path(__file__).resolve().parent
TYPES = {".html", ".css", ".js", ".mjs", ".json", ".svg", ".png", ".jpg",
         ".jpeg", ".webp", ".gif", ".ico", ".woff", ".woff2", ".webm", ".mp3"}
SKIP = {"node_modules", "venv"}
PULL_TOKEN = secrets.token_urlsafe(32)
PULL_LOCK = Lock()
BACKGROUND = False


class PullError(Exception):
    """Pesan aman untuk UI, tanpa keluaran Git yang mungkin mengandung kredensial."""


def git(*args, timeout=15):
    env = {**os.environ, "GIT_TERMINAL_PROMPT": "0", "GCM_INTERACTIVE": "Never"}
    flags = subprocess.CREATE_NO_WINDOW if BACKGROUND and sys.platform == "win32" else 0
    return subprocess.run(["git", *args], cwd=ROOT, env=env, capture_output=True,
                          text=True, encoding="utf-8", errors="replace", timeout=timeout,
                          creationflags=flags)


# Hanya susun ulang progres numerik dari tahap Git yang dikenal. Jangan
# meneruskan output mentah: remote bisa mencetak URL, kredensial atau teks lain.
def safe_git_progress(line):
    match = re.match(
        r"^\s*(remote: )?(Enumerating objects|Counting objects|Compressing objects|"
        r"Receiving objects|Resolving deltas|Unpacking objects|Updating files|Checking out files):"
        r"\s*(?:(\d{1,3})%\s*\((\d{1,12})/(\d{1,12})\)|(\d{1,12})(?=,|\s|$))",
        line, re.ASCII)
    if not match:
        return None
    remote, stage, percent, current, total, count = match.groups()
    if percent is not None:
        if int(percent) > 100 or int(current) > int(total):
            return None
        value = f"{int(percent)}% ({int(current)}/{int(total)})"
    else:
        value = str(int(count))
    return f"{remote or ''}{stage}: {value}"


def git_pull_progress(args, report, timeout=120):
    env = {**os.environ, "GIT_TERMINAL_PROMPT": "0", "GCM_INTERACTIVE": "Never", "LC_ALL": "C"}
    flags = subprocess.CREATE_NO_WINDOW if BACKGROUND and sys.platform == "win32" else 0
    command = ["git", *args, "--progress"]
    proc = subprocess.Popen(command, cwd=ROOT, env=env, stdout=subprocess.PIPE,
                            stderr=subprocess.STDOUT, text=True, encoding="utf-8",
                            errors="replace", bufsize=1, creationflags=flags)
    # Reader menguras pipe, tetapi hanya menyimpan pesan terbaru. Thread HTTP
    # tetap mengendalikan timeout dan pengiriman; remote tidak bisa menumpuk log.
    lock = Lock()
    latest = None
    sent = None
    def read():
        nonlocal latest
        with proc.stdout:
            for line in proc.stdout:
                message = safe_git_progress(line)
                if message:
                    with lock:
                        latest = message
    def send_latest():
        nonlocal sent
        with lock:
            message = latest
        if message and message != sent:
            sent = message
            report(message)
    reader = Thread(target=read, daemon=True)
    reader.start()
    deadline = time.monotonic() + timeout
    try:
        while proc.poll() is None:
            if time.monotonic() >= deadline:
                raise subprocess.TimeoutExpired(command, timeout)
            send_latest()
            time.sleep(0.1)
        reader.join(timeout=1)
        send_latest()
        return proc.returncode
    finally:
        if proc.poll() is None:
            proc.kill()
            proc.wait()
        reader.join(timeout=1)


def pull_current_branch(emit=None):
    """Hanya fast-forward branch lokal aktif melalui upstream yang sudah dikonfigurasi."""
    report = emit or (lambda _message: None)
    try:
        report("Memeriksa repository Git…")
        top = git("rev-parse", "--show-toplevel")
        if top.returncode or Path(top.stdout.strip()).resolve() != ROOT:
            raise PullError("Folder Kanvas bukan clone Git. Jalankan dari folder repository.")
        report("Memeriksa branch aktif dan upstream…")
        branch = git("symbolic-ref", "--quiet", "--short", "HEAD")
        if branch.returncode:
            raise PullError("HEAD tidak berada pada branch. Pilih branch melalui terminal.")
        upstream = git("rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{upstream}")
        if upstream.returncode:
            raise PullError("Branch belum memiliki upstream. Atur melalui terminal.")
        report("Memeriksa perubahan lokal…")
        status = git("status", "--porcelain=v1", "--untracked-files=normal")
        if status.returncode:
            raise PullError("Status Git tidak dapat dibaca. Periksa melalui terminal.")
        if status.stdout.strip():
            raise PullError("Ada perubahan atau file lokal belum tercatat. Commit, stash, atau rapikan melalui terminal dahulu.")
        before = git("rev-parse", "HEAD")
        if before.returncode:
            raise PullError("Commit aktif tidak dapat dibaca.")
        server_path = ROOT / "server.py"
        before_source = server_path.read_bytes() if server_path.is_file() else None
        args = ("pull", "--ff-only", "--no-rebase", "--no-autostash", "--no-recurse-submodules")
        report("Menjalankan git pull --ff-only…")
        code = git_pull_progress(args, report) if emit else git(*args, timeout=120).returncode
        if code:
            raise PullError("Pull gagal. Periksa koneksi, login Git, atau branch yang divergen melalui terminal.")
        report("Memeriksa commit terbaru…")
        after = git("rev-parse", "HEAD")
        if after.returncode:
            raise PullError("Pull selesai, tetapi commit terbaru tidak dapat diperiksa.")
        updated = before.stdout.strip() != after.stdout.strip()
        outcome = {"ok": True, "updated": updated, "branch": branch.stdout.strip(),
                   "restart": False,
                   "message": "Pull berhasil. Memuat ulang Kanvas…" if updated else
                              "Tidak ada commit baru yang diterapkan."}
        if updated:
            try:
                after_source = server_path.read_bytes() if server_path.is_file() else None
                if after_source != before_source:
                    if after_source is None:
                        raise SyntaxError("server.py tidak ditemukan")
                    compile(after_source, str(server_path), "exec")
                    outcome.update(restart=True, message="Pull berhasil. Server sedang restart…")
            except (OSError, SyntaxError, ValueError):
                # Git sudah berhasil: biarkan proses lama tetap hidup jika
                # file pengganti hilang atau tidak dapat dikompilasi.
                outcome.update(restartBlocked=True,
                               message="Pull berhasil, tetapi server.py tidak valid. Server lama tetap berjalan. Perbaiki melalui terminal.")
        return outcome
    except FileNotFoundError:
        raise PullError("Git tidak ditemukan. Pasang Git dan pastikan tersedia di PATH.") from None
    except subprocess.TimeoutExpired:
        raise PullError("Operasi Git melewati batas waktu. Periksa koneksi dan status repository melalui terminal.") from None
    except OSError:
        raise PullError("Git tidak dapat dijalankan. Periksa server dan Git melalui terminal.") from None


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
  const {version: initial, pullToken} = document.currentScript.dataset;
  const button = document.getElementById('gitPull');
  const stopButton = document.getElementById('serverStop');
  const status = document.getElementById('gitPullStatus');
  const statusText = document.getElementById('gitPullStatusText') || status;
  const statusClose = document.getElementById('gitPullStatusClose');
  const overlay = document.getElementById('gitPullOverlay');
  const message = document.getElementById('gitPullMessage');
  const progress = document.getElementById('gitPullProgress');
  const elapsed = document.getElementById('gitPullElapsed');
  let pulling = false, stopping = false, stopped = false, reloadPaused = false, hideTimer;
  let pullStarted = null, elapsedTimer, errorVisible = false;
  function dismissStatus() {
    clearTimeout(hideTimer);
    errorVisible = false;
    if (status) status.hidden = true;
    if (statusClose) statusClose.hidden = true;
  }
  function show(message, persistent = false, isError = false) {
    if (!status) return;
    clearTimeout(hideTimer);
    errorVisible = isError;
    statusText.textContent = message;
    status.hidden = false;
    status.setAttribute('data-error', String(isError));
    if (statusClose) statusClose.hidden = !isError;
    if (!persistent && !isError) hideTimer = setTimeout(dismissStatus, 6500);
  }
  function showError(message) {
    show(message, true, true);
  }
  statusClose?.addEventListener('click', dismissStatus);
  function showElapsed() {
    if (elapsed && pullStarted !== null) {
      elapsed.textContent = Math.floor((performance.now() - pullStarted) / 1000) + ' detik';
    }
  }
  function tickElapsed() {
    if (pullStarted === null) return;
    showElapsed();
    elapsedTimer = setTimeout(tickElapsed, 1000);
  }
  function loading(active, complete = false, label = 'Menarik pembaruan Git…') {
    clearTimeout(elapsedTimer);
    if (!overlay) return;
    overlay.hidden = !active;
    overlay.setAttribute('data-complete', String(complete));
    if (message) message.textContent = label;
    // Persentase tahap Git bukan persentase keseluruhan; bar penuh hanya saat selesai.
    if (complete) progress?.setAttribute('aria-valuenow', '100');
    else progress?.removeAttribute('aria-valuenow');
    if (active) {
      if (status) status.hidden = true;
      if (pullStarted === null) pullStarted = performance.now();
      showElapsed();
      if (!complete) elapsedTimer = setTimeout(tickElapsed, 1000);
    } else {
      pullStarted = null;
    }
  }
  async function readPullResult(response) {
    if (!response.headers?.get('Content-Type')?.includes('application/x-ndjson')) return response.json();
    const reader = response.body?.getReader();
    if (!reader) throw new Error('Respons progres Git tidak tersedia.');
    const decoder = new TextDecoder();
    let buffer = '', result = null;
    function accept(line) {
      if (!line.trim()) return;
      const event = JSON.parse(line);
      if (event.type === 'progress' && typeof event.message === 'string') {
        if (message) message.textContent = event.message; // Ganti satu pesan, bukan log terminal.
      } else if (event.type === 'result') {
        result = event.result;
      }
    }
    try {
      while (true) {
        const {value, done} = await reader.read();
        buffer += decoder.decode(value, {stream: !done});
        const lines = buffer.split(String.fromCharCode(10));
        buffer = lines.pop();
        for (const line of lines) accept(line);
        if (done) break;
      }
      if (buffer) accept(buffer);
    } catch {
      throw new Error('Respons progres terputus. Periksa status repository sebelum mencoba lagi.');
    } finally {
      reader.releaseLock();
    }
    if (!result) throw new Error('Hasil pull tidak diterima. Periksa status repository terlebih dahulu.');
    return result;
  }
  async function waitForRestart(attempt = 0) {
    try {
      const response = await fetch('/__version', {cache: 'no-store'});
      if (response.ok && await response.text() !== initial) {
        loading(true, true, 'Server siap. Memuat ulang Kanvas…');
        location.reload();
        return;
      }
    } catch {}
    if (attempt < 60) {
      setTimeout(() => waitForRestart(attempt + 1), 500);
      return;
    }
    loading(false);
    showError('Server belum kembali. Periksa log atau jalankan Mulai.pyw jika diperlukan.');
    pulling = false;
    reloadPaused = false;
    button.disabled = false;
    if (stopButton) stopButton.disabled = false;
    button.setAttribute('aria-busy', 'false');
  }
  if (button && pullToken) {
    button.hidden = false;
    button.addEventListener('click', async () => {
      if (pulling || stopping || stopped) return;
      pulling = true;
      button.disabled = true;
      if (stopButton) stopButton.disabled = true;
      button.setAttribute('aria-busy', 'true');
      show('Pull branch aktif…', true);
      loading(true);
      try {
        const response = await fetch('/__git_pull', {
          method: 'POST', headers: {'X-Kanvas-Pull-Token': pullToken, 'Accept': 'application/x-ndjson'},
          credentials: 'same-origin', cache: 'no-store'
        });
        const result = await readPullResult(response);
        if (!response.ok || !result.ok) throw new Error(result.message || 'Pull gagal.');
        if (result.updated) reloadPaused = Boolean(result.restartBlocked);
        if (result.restartBlocked) showError(result.message);
        else show(result.message, Boolean(result.restart));
        if (result.restart) {
          loading(true, false, 'Pull berhasil. Menunggu server memulai ulang…');
          // Selama proses lama menghentikan listener, versi mengembalikan 503.
          // Tunggu instance baru sebelum reload agar sesi tab tetap utuh.
          setTimeout(waitForRestart, 500);
          return;
        }
        if (result.updated && !result.restartBlocked) {
          loading(true, true, 'Pembaruan selesai. Memuat ulang Kanvas…');
          // pagehide menyimpan sesi proyek sebelum reload, seperti auto-reload biasa.
          setTimeout(() => location.reload(), 500);
          return;
        }
      } catch (error) {
        showError(error.message || 'Server lokal tidak dapat dihubungi.');
      }
      loading(false);
      pulling = false;
      button.disabled = false;
      if (stopButton) stopButton.disabled = false;
      button.setAttribute('aria-busy', 'false');
    });
  }
  if (stopButton && pullToken) {
    stopButton.hidden = false;
    stopButton.addEventListener('click', async () => {
      if (pulling || stopping || stopped) return;
      if (!window.confirm('Hentikan server lokal? Halaman Kanvas tetap terbuka.')) return;
      stopping = true;
      stopButton.disabled = true;
      if (button) button.disabled = true;
      stopButton.setAttribute('aria-busy', 'true');
      show('Menghentikan server…', true);
      try {
        const response = await fetch('/__server_stop', {
          method: 'POST', headers: {'X-Kanvas-Pull-Token': pullToken},
          credentials: 'same-origin', cache: 'no-store'
        });
        const result = await response.json();
        if (!response.ok || !result.ok) throw new Error(result.message || 'Gagal menghentikan server.');
        stopped = true;
        show('Server berhenti. Jalankan Mulai.pyw untuk membuka kembali.', true);
      } catch (error) {
        show(error.message || 'Server lokal tidak dapat dihubungi.');
        stopButton.disabled = false;
        if (button) button.disabled = false;
      }
      stopping = false;
      stopButton.setAttribute('aria-busy', 'false');
    });
  }
  async function check() {
    if (stopped) return;
    try {
      // Jangan otomatis reload sebelum pengguna sempat membaca dan menutup error.
      if (!pulling && !stopping && !reloadPaused && !errorVisible) {
        const response = await fetch('/__version', {cache: 'no-store'});
        if (response.ok && await response.text() !== initial && !pulling && !stopping && !stopped && !reloadPaused && !errorVisible) {
          location.reload();
          return;
        }
      }
    } catch {}
    if (!stopped) setTimeout(check, 700);
  }
  setTimeout(check, 700);
})();
</script>
"""


def stamp():
    # Restart server mengganti token, sehingga tab lama ikut memuat sesi kontrol baru.
    return hashlib.sha256((PULL_TOKEN + json.dumps(version())).encode()).hexdigest()


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        try:
            url = unquote(urlsplit(self.path).path)
            if url == "/__version":
                # Jangan reload di tengah git pull (checkout file belum selesai).
                if PULL_LOCK.locked() or getattr(self.server, "stopping", False):
                    return self.reply(b"Kontrol server sedang berjalan", "text/plain", 503)
                return self.reply(stamp().encode(), "text/plain")
            path = (ROOT / (url.lstrip("/") or "index.html")).resolve()
            if not path.is_relative_to(ROOT) or not allowed(path) or not path.is_file():
                return self.send_error(404)
            if path.suffix.lower() == ".html":
                token = stamp()
                html = path.read_text(encoding="utf-8")
                script = RELOAD.replace("<script>", f'<script data-version="{token}" data-pull-token="{PULL_TOKEN}">')
                pos = html.lower().rfind("</body>")
                html = html + script if pos < 0 else html[:pos] + script + html[pos:]
                return self.reply(html.encode(), "text/html; charset=utf-8")
            self.reply(path.read_bytes(), guess_type(path.name)[0] or "application/octet-stream")
        except (ValueError, OSError):
            self.send_error(404)

    def do_POST(self):
        if self.path not in ("/__git_pull", "/__server_stop"):
            return self.send_error(404)
        # Tolak situs luar (termasuk DNS rebinding) dan request tanpa token
        # yang hanya disediakan melalui halaman server lokal.
        host = self.headers.get("Host", "")
        origins = {f"127.0.0.1:{self.server.server_port}", f"localhost:{self.server.server_port}"}
        if (self.client_address[0] != "127.0.0.1" or host not in origins or
                self.headers.get("Origin") != f"http://{host}" or
                not secrets.compare_digest(self.headers.get("X-Kanvas-Pull-Token", "").encode("utf-8"), PULL_TOKEN.encode("ascii"))):
            return self.json_reply({"ok": False, "message": "Kontrol server hanya diizinkan dari halaman server lokal."}, 403)
        if self.headers.get("Content-Length", "0") != "0" or self.headers.get("Transfer-Encoding"):
            return self.json_reply({"ok": False, "message": "Request kontrol server tidak valid."}, 400)
        if not PULL_LOCK.acquire(blocking=False):
            return self.json_reply({"ok": False, "message": "Pull sedang berjalan. Tunggu sampai selesai."}, 409)
        stop_requested = False
        try:
            if getattr(self.server, "stopping", False):
                return self.json_reply({"ok": False, "message": "Server sedang dihentikan."}, 409)
            if self.path == "/__server_stop":
                self.server.stopping = stop_requested = True
                return self.json_reply({"ok": True, "message": "Server berhenti."})
            # Klien baru meminta aliran pesan; halaman lama tetap menerima JSON biasa.
            streaming = self.headers.get("Accept") == "application/x-ndjson"
            send_event = self.begin_pull_events() if streaming else None
            try:
                if streaming:
                    result = pull_current_branch(lambda message: send_event({"type": "progress", "message": message}))
                else:
                    result = pull_current_branch()
            except PullError as error:
                result = {"ok": False, "message": str(error)}
            if result.get("restart"):
                self.server.restart_requested = True
                self.server.stopping = stop_requested = True
            if streaming:
                return send_event({"type": "result", "result": result})
            return self.json_reply(result, 200 if result.get("ok") else 409)
        finally:
            PULL_LOCK.release()
            if stop_requested:
                # Handler memakai thread terpisah dari serve_forever.
                # Jawab browser dahulu, baru hentikan listener secara normal.
                self.server.shutdown()

    def begin_pull_events(self):
        connected = True
        try:
            # HTTP/1.0: EOF mengakhiri respons tanpa Content-Length.
            self.close_connection = True
            self.connection.settimeout(5)
            self.send_response(200)
            self.send_header("Content-Type", "application/x-ndjson; charset=utf-8")
            self.send_header("Cache-Control", "no-store")
            self.send_header("Connection", "close")
            self.end_headers()
        except OSError:
            connected = False

        def send(event):
            nonlocal connected
            if not connected:
                return
            try:
                self.wfile.write(json.dumps(event).encode() + b"\n")
                self.wfile.flush()
            except OSError:
                # Tab ditutup: Git tetap diselesaikan dan restart tetap dijalankan.
                connected = False
        return send

    def json_reply(self, result, status=200):
        return self.reply(json.dumps(result).encode(), "application/json; charset=utf-8", status)

    def reply(self, data, mime, status=200):
        self.send_response(status)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(data)

    def log_request(self, *args):
        if self.path != "/__version":
            super().log_request(*args)


def open_canvas(url):
    if sys.platform == "win32":
        candidates = [Path(os.environ[key]) / "Google/Chrome/Application/chrome.exe"
                      for key in ("LOCALAPPDATA", "PROGRAMFILES", "PROGRAMFILES(X86)")
                      if os.environ.get(key)]
    elif sys.platform == "darwin":
        app = "Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
        candidates = [Path("/") / app, Path.home() / app]
    else:
        candidates = [shutil.which(name) for name in ("google-chrome", "google-chrome-stable")]
    for chrome in candidates:
        if chrome and Path(chrome).is_file():
            try:
                subprocess.Popen([str(chrome), url])
                return
            except OSError:
                continue
    print("Chrome tidak ditemukan. Mencoba browser bawaan.", flush=True)
    if not webbrowser.open_new_tab(url):
        print(f"Buka {url} secara manual.", flush=True)


def run_server(args):
    with ThreadingHTTPServer(("127.0.0.1", args.port), Handler) as server:
        url = f"http://127.0.0.1:{server.server_port}/"
        print(f"Kanvas: {url} | Klik ikon power untuk berhenti", flush=True)
        if not args.no_browser:
            Thread(target=open_canvas, args=(url,), daemon=True).start()
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
        restart_port = server.server_port if getattr(server, "restart_requested", False) else None
        print("Server Kanvas memulai ulang." if restart_port is not None else "Server Kanvas berhenti.", flush=True)
    return restart_port  # listener telah ditutup sebelum memulai proses baru


def restart_server(port, background):
    # Jangan membuka tab kedua. Gunakan interpreter yang sama (pythonw pada
    # launcher Windows) dan port aktual dari listener lama.
    command = [sys.executable, str(ROOT / "server.py"), str(port), "--no-browser"]
    if background or sys.platform == "win32":
        command.append("--background")
    if sys.platform == "win32":
        # Popen menangani quoting path Windows; proses baru tidak memakai CMD.
        subprocess.Popen(command, cwd=ROOT, creationflags=subprocess.CREATE_NO_WINDOW,
                         close_fds=True)
    else:
        # Ganti proses lama pada sistem POSIX, tanpa meninggalkan proses ganda.
        os.execv(sys.executable, command)


def main():
    global BACKGROUND
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("port", nargs="?", type=int, default=8000)
    parser.add_argument("--no-browser", action="store_true", help="Tanpa membuka browser")
    parser.add_argument("--background", action="store_true", help="Mode tanpa konsol (Mulai.pyw)")
    args = parser.parse_args()
    BACKGROUND = args.background
    if not BACKGROUND:
        restart_port = run_server(args)
        if restart_port is not None:
            restart_server(restart_port, BACKGROUND)
        return
    # pythonw tidak memiliki stdout/stderr; arahkan log keluar repository
    # supaya log tidak membuat working tree Git kotor.
    log_id = hashlib.sha256(str(ROOT).encode("utf-8")).hexdigest()[:12]
    log_path = Path(tempfile.gettempdir()) / f"kanvas-server-{log_id}.log"
    try:
        with log_path.open("a", encoding="utf-8", errors="replace", buffering=1) as log:
            with redirect_stdout(log), redirect_stderr(log):
                restart_port = run_server(args)
        if restart_port is not None:
            restart_server(restart_port, BACKGROUND)
    except OSError as error:
        message = f"Server Kanvas tidak dapat dimulai. Periksa apakah port {args.port} sudah digunakan.\n{error}"
        if sys.platform == "win32":
            import ctypes
            ctypes.windll.user32.MessageBoxW(None, message, "Kanvas", 0x10)
        else:
            print(message, file=sys.stderr)
        raise SystemExit(1) from None


if __name__ == "__main__":
    main()
