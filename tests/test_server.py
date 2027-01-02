"""Tes integrasi pull Git (remote bare lokal, tanpa jaringan GitHub)."""
import json
import os
import re
import socket
import sys
import time
import subprocess
import tempfile
import threading
import unittest
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import Request, urlopen
from unittest.mock import patch

import server


def git(root, *args):
    return subprocess.run(["git", *args], cwd=root, check=True,
                          capture_output=True, text=True).stdout.strip()


class GitPullTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        root = Path(self.tmp.name)
        self.origin = root / "origin.git"
        self.seed = root / "seed"
        self.clone = root / "clone"
        git(root, "init", "--bare", str(self.origin))
        git(root, "init", "-b", "procedural-sprite", str(self.seed))
        self.configure(self.seed)
        self.commit(self.seed, "index.html", "initial")
        git(self.seed, "remote", "add", "origin", str(self.origin))
        git(self.seed, "push", "-u", "origin", "procedural-sprite")
        git(root, "clone", "-b", "procedural-sprite", str(self.origin), str(self.clone))
        self.configure(self.clone)
        root_patch = patch.object(server, "ROOT", self.clone.resolve())
        root_patch.start()
        self.addCleanup(root_patch.stop)

    @staticmethod
    def configure(root):
        git(root, "config", "user.name", "Kanvas Test")
        git(root, "config", "user.email", "test@example.invalid")
        git(root, "config", "commit.gpgsign", "false")

    @staticmethod
    def commit(root, path, content):
        (root / path).write_text(content, encoding="utf-8")
        git(root, "add", path)
        git(root, "commit", "-m", content)

    def advance_remote(self):
        self.commit(self.seed, "index.html", "remote update")
        git(self.seed, "push")

    def test_fast_forward_and_no_change(self):
        self.advance_remote()
        result = server.pull_current_branch()
        self.assertTrue(result["ok"])
        self.assertTrue(result["updated"])
        self.assertEqual(result["branch"], "procedural-sprite")
        self.assertEqual((self.clone / "index.html").read_text(), "remote update")
        self.assertEqual(git(self.clone, "rev-parse", "HEAD"), git(self.seed, "rev-parse", "HEAD"))
        self.assertFalse(server.pull_current_branch()["updated"])

    def test_real_pull_emits_safe_progress_and_updates_head(self):
        self.advance_remote()
        messages = []
        result = server.pull_current_branch(messages.append)
        self.assertTrue(result["updated"])
        self.assertIn("Menjalankan git pull --ff-only…", messages)
        self.assertIn("Memeriksa commit terbaru…", messages)
        self.assertTrue(any(server.safe_git_progress(m) == m for m in messages), messages)
        self.assertFalse(any(str(self.origin) in m for m in messages))
        self.assertEqual(git(self.clone, "rev-parse", "HEAD"), git(self.seed, "rev-parse", "HEAD"))

    def test_refuses_dirty_tracked_and_untracked(self):
        self.advance_remote()
        initial = git(self.clone, "rev-parse", "HEAD")
        for path in ["index.html", "local.json"]:
            with self.subTest(path=path):
                (self.clone / path).write_text("local work")
                with self.assertRaisesRegex(server.PullError, "perubahan atau file lokal"):
                    server.pull_current_branch()
                self.assertEqual((self.clone / path).read_text(), "local work")
                self.assertEqual(git(self.clone, "rev-parse", "HEAD"), initial)
                if path == "index.html":
                    git(self.clone, "restore", path)
                else:
                    (self.clone / path).unlink()

    def test_refuses_diverged_no_merge_or_rebase(self):
        self.advance_remote()
        self.commit(self.clone, "local.txt", "local commit")
        before = git(self.clone, "rev-parse", "HEAD")
        for emit in (None, lambda _message: None):
            with self.assertRaisesRegex(server.PullError, "Pull gagal"):
                server.pull_current_branch(emit)
        self.assertEqual(git(self.clone, "rev-parse", "HEAD"), before)
        self.assertEqual(git(self.clone, "status", "--porcelain"), "")

    def test_detached_and_missing_upstream(self):
        git(self.clone, "checkout", "--detach")
        with self.assertRaisesRegex(server.PullError, "HEAD tidak berada"):
            server.pull_current_branch()
        git(self.clone, "checkout", "-b", "experiment")
        with self.assertRaisesRegex(server.PullError, "belum memiliki upstream"):
            server.pull_current_branch()


    def test_restart_only_when_server_changes_and_syntax_is_valid(self):
        self.advance_remote()
        self.assertFalse(server.pull_current_branch()["restart"])
        self.commit(self.seed, "server.py", "print('new server')")
        git(self.seed, "push")
        changed = server.pull_current_branch()
        self.assertTrue(changed["updated"])
        self.assertTrue(changed["restart"])
        self.assertFalse(server.pull_current_branch()["restart"])
        self.commit(self.seed, "server.py", "def invalid(")
        git(self.seed, "push")
        invalid = server.pull_current_branch()
        self.assertTrue(invalid["updated"])
        self.assertFalse(invalid["restart"])
        self.assertTrue(invalid["restartBlocked"])

    def test_actual_pull_restarts_server_on_same_port_and_reloads_updated_code(self):
        root = Path(__file__).resolve().parents[1]
        source = (root / "server.py").read_text(encoding="utf-8")
        (self.seed / "server.py").write_text(source, encoding="utf-8")
        git(self.seed, "add", "server.py")
        git(self.seed, "commit", "-m", "install server")
        git(self.seed, "push")
        git(self.clone, "pull", "--ff-only")
        with socket.socket() as sock:
            sock.bind(("127.0.0.1", 0))
            port = sock.getsockname()[1]
        origin = f"http://127.0.0.1:{port}"

        def get_html():
            with urlopen(origin + "/", timeout=0.5) as response:
                return response.read().decode()

        def token_for(html):
            return re.search(r'data-pull-token="([^"]+)"', html).group(1)

        def wait_html(different_from=None):
            deadline = time.monotonic() + 10
            while time.monotonic() < deadline:
                try:
                    html = get_html()
                    if token_for(html) != different_from:
                        return html
                except (OSError, AttributeError):
                    pass
                time.sleep(0.08)
            self.fail("server tidak siap pada port yang sama")

        def post(path, token, live=False):
            headers = {"Origin": origin, "X-Kanvas-Pull-Token": token}
            if live:
                headers["Accept"] = "application/x-ndjson"
            req = Request(origin + path, method="POST", headers=headers)
            with urlopen(req, timeout=8) as response:
                if live:
                    self.assertEqual(response.headers.get_content_type(), "application/x-ndjson")
                    events = [json.loads(line) for line in response]
                    self.assertTrue(any(e["type"] == "progress" for e in events))
                    self.assertEqual(events[-1]["type"], "result")
                    return events[-1]["result"]
                return json.loads(response.read())

        with tempfile.TemporaryDirectory() as temp:
            env = dict(os.environ, TEMP=temp, TMP=temp, TMPDIR=temp)
            process = subprocess.Popen(
                [sys.executable, "-B", str(self.clone / "server.py"), str(port), "--no-browser", "--background"],
                cwd=self.clone, env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            try:
                initial = token_for(wait_html())
                self.advance_remote()
                ordinary = post("/__git_pull", initial)
                self.assertTrue(ordinary["updated"])
                self.assertFalse(ordinary["restart"])
                self.assertEqual(token_for(get_html()), initial)
                new_source = source.replace('data-pull-token="{PULL_TOKEN}">', 'data-pull-token="{PULL_TOKEN}" data-backend-v2="yes">', 1)
                self.assertNotEqual(new_source, source)
                (self.seed / "server.py").write_text(new_source, encoding="utf-8")
                git(self.seed, "add", "server.py")
                git(self.seed, "commit", "-m", "update server")
                git(self.seed, "push")
                result = post("/__git_pull", initial, live=True)
                self.assertTrue(result["restart"])
                html = wait_html(different_from=initial)
                self.assertIn('data-backend-v2="yes"', html)
                self.assertEqual(git(self.clone, "rev-parse", "HEAD"), git(self.seed, "rev-parse", "HEAD"))
                self.assertTrue(post("/__server_stop", token_for(html))["ok"])
                self.assertEqual(process.wait(timeout=5), 0)
            finally:
                try:
                    post("/__server_stop", token_for(get_html()))
                except (OSError, AttributeError):
                    pass
                if process.poll() is None:
                    process.terminate()
                    process.wait(timeout=5)


class GitProgressTests(unittest.TestCase):
    def test_progress_only_reconstructs_known_stage_and_numeric_values(self):
        cases = {
            "remote: Enumerating objects: 12, done.": "remote: Enumerating objects: 12",
            "remote: Counting objects: 65% (65/100), secret=https://user:pass@host": "remote: Counting objects: 65% (65/100)",
            "Receiving objects: 100% (4/4), 250 bytes | 50 KiB/s, done.": "Receiving objects: 100% (4/4)",
            "Resolving deltas: 50% (1/2)": "Resolving deltas: 50% (1/2)",
            "fatal: https://user:secret@host": None,
            "From https://user:secret@host": None,
            "remote: arbitrary password: 100%": None,
            "Receiving objects: 999% (4/4)": None,
            "Receiving objects: 50% (9/4)": None,
        }
        for line, expected in cases.items():
            with self.subTest(line=line):
                self.assertEqual(server.safe_git_progress(line), expected)


class EndpointTests(unittest.TestCase):
    def setUp(self):
        self.httpd = server.ThreadingHTTPServer(("127.0.0.1", 0), server.Handler)
        self.thread = threading.Thread(target=self.httpd.serve_forever, daemon=True)
        self.thread.start()
        self.addCleanup(self.httpd.server_close)
        self.addCleanup(self.thread.join)
        self.addCleanup(self.httpd.shutdown)
        self.origin = f"http://127.0.0.1:{self.httpd.server_port}"
        self.root_patch = patch.object(server, "ROOT", Path(__file__).resolve().parents[1])
        self.root_patch.start()
        self.addCleanup(self.root_patch.stop)

    def request(self, path="/__git_pull", method="POST", headers=None, data=None):
        req = Request(self.origin + path, method=method, headers=headers or {}, data=data)
        try:
            with urlopen(req, timeout=5) as res:
                return res.status, res.read().decode()
        except HTTPError as error:
            return error.code, error.read().decode()

    def valid_headers(self):
        return {"Origin": self.origin, "X-Kanvas-Pull-Token": server.PULL_TOKEN}

    def test_page_injects_token_and_get_does_not_run_pull(self):
        with patch.object(server, "pull_current_branch") as pull:
            code, body = self.request("/", method="GET")
            self.assertEqual(code, 200)
            self.assertIn(f'data-pull-token="{server.PULL_TOKEN}"', body)
            self.assertIn('id="gitPull" hidden', body)
            self.assertIn('id="serverStop" hidden', body)
            self.assertEqual(self.request(method="GET")[0], 404)
            pull.assert_not_called()

    def test_rejects_cross_origin_wrong_host_token_and_body(self):
        good = self.valid_headers()
        with patch.object(server, "pull_current_branch") as pull:
            for headers in ({}, {**good, "Origin": "https://outside.invalid"},
                            {**good, "Host": "outside.invalid"},
                            {**good, "X-Kanvas-Pull-Token": "incorrect"}):
                with self.subTest(headers=list(headers)):
                    self.assertEqual(self.request(headers=headers)[0], 403)
            self.assertEqual(self.request(headers=good, data=b'{"command":"push"}')[0], 400)
            pull.assert_not_called()

    def test_valid_click_and_lock_suppress_parallel_pull_and_reload(self):
        result = {"ok": True, "updated": True, "branch": "procedural-sprite"}
        with patch.object(server, "pull_current_branch", return_value=result) as pull:
            server.PULL_LOCK.acquire()
            try:
                self.assertEqual(self.request(headers=self.valid_headers())[0], 409)
                self.assertEqual(self.request("/__version", method="GET")[0], 503)
                pull.assert_not_called()
            finally:
                server.PULL_LOCK.release()
            code, body = self.request(headers=self.valid_headers())
            self.assertEqual(code, 200)
            self.assertEqual(json.loads(body), result)
            pull.assert_called_once_with()
            self.assertEqual(self.request("/__version", method="GET")[0], 200)

    def test_stream_emits_progress_before_completion_and_keeps_pull_lock(self):
        headers = {**self.valid_headers(), "Accept": "application/x-ndjson"}
        release = threading.Event()
        result = {"ok": True, "updated": False, "message": "Sudah terbaru."}
        def fake_pull(emit):
            emit("Receiving objects: 65% (65/100)")
            if not release.wait(timeout=4):
                raise server.PullError("Timeout test.")
            emit("Resolving deltas: 100% (10/10)")
            return result
        with patch.object(server, "pull_current_branch", side_effect=fake_pull) as pull:
            try:
                req = Request(self.origin + "/__git_pull", method="POST", headers=headers)
                with urlopen(req, timeout=5) as response:
                    self.assertEqual(response.headers.get_content_type(), "application/x-ndjson")
                    self.assertEqual(json.loads(response.readline()), {"type": "progress", "message": "Receiving objects: 65% (65/100)"})
                    self.assertEqual(self.request("/__version", method="GET")[0], 503)
                    self.assertEqual(self.request(headers=headers)[0], 409)
                    release.set()
                    self.assertEqual(json.loads(response.readline()), {"type": "progress", "message": "Resolving deltas: 100% (10/10)"})
                    self.assertEqual(json.loads(response.readline()), {"type": "result", "result": result})
            finally:
                release.set()
            self.assertEqual(pull.call_count, 1)
            self.assertEqual(self.request("/__version", method="GET")[0], 200)

    def test_stream_error_is_final_event_and_requires_same_origin_token(self):
        headers = {**self.valid_headers(), "Accept": "application/x-ndjson"}
        with patch.object(server, "pull_current_branch", side_effect=server.PullError("Pull gagal.")) as pull:
            self.assertEqual(self.request(headers={**headers, "Origin": "https://outside.invalid"})[0], 403)
            pull.assert_not_called()
            code, body = self.request(headers=headers)
            self.assertEqual(code, 200)
            self.assertEqual(json.loads(body), {"type": "result", "result": {"ok": False, "message": "Pull gagal."}})
            pull.assert_called_once()

    def test_git_failure_is_reported_safely(self):
        with patch.object(server, "pull_current_branch", side_effect=server.PullError("Pull gagal.")):
            code, body = self.request(headers=self.valid_headers())
            self.assertEqual(code, 409)
            self.assertEqual(json.loads(body), {"ok": False, "message": "Pull gagal."})


    def test_stop_rejects_invalid_origin_token_and_existing_pull(self):
        good = self.valid_headers()
        for headers in ({}, {**good, "Origin": "https://outside.invalid"},
                        {**good, "Host": "outside.invalid"},
                        {**good, "X-Kanvas-Pull-Token": "incorrect"}):
            self.assertEqual(self.request("/__server_stop", headers=headers)[0], 403)
        self.assertEqual(self.request("/__server_stop", method="GET")[0], 404)
        self.assertEqual(self.request("/__server_stop", headers=good, data=b"stop")[0], 400)
        server.PULL_LOCK.acquire()
        try:
            self.assertEqual(self.request("/__server_stop", headers=good)[0], 409)
        finally:
            server.PULL_LOCK.release()
        self.assertTrue(self.thread.is_alive())

    def test_stop_replies_and_terminates_server_loop_without_running_git(self):
        with patch.object(server, "pull_current_branch") as pull:
            code, body = self.request("/__server_stop", headers=self.valid_headers())
            self.assertEqual(code, 200)
            self.assertTrue(json.loads(body)["ok"])
            self.thread.join(timeout=3)
            self.assertFalse(self.thread.is_alive())
            pull.assert_not_called()


class LauncherTests(unittest.TestCase):
    def test_background_launcher_process_stops_and_releases_port(self):
        root = Path(__file__).resolve().parents[1]
        with socket.socket() as sock:
            sock.bind(("127.0.0.1", 0))
            port = sock.getsockname()[1]
        origin = f"http://127.0.0.1:{port}"
        with tempfile.TemporaryDirectory() as temp:
            env = dict(os.environ, TEMP=temp, TMP=temp, TMPDIR=temp)
            process = subprocess.Popen(
                [sys.executable, "-B", str(root / "Mulai.pyw"), str(port), "--no-browser"],
                cwd=root, env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            try:
                deadline=time.monotonic()+8
                html=None
                while time.monotonic()<deadline and process.poll() is None:
                    try:
                        with urlopen(origin + "/", timeout=0.5) as res:
                            html=res.read().decode()
                        break
                    except OSError:
                        time.sleep(0.05)
                self.assertIsNotNone(html, "launcher tidak membuka server")
                token=re.search(r'data-pull-token="([^"]+)"',html).group(1)
                req=Request(origin+"/__server_stop", method="POST",
                            headers={"Origin":origin,"X-Kanvas-Pull-Token":token})
                with urlopen(req,timeout=3) as res:
                    self.assertTrue(json.loads(res.read())["ok"])
                self.assertEqual(process.wait(timeout=5),0)
                with self.assertRaises(OSError):
                    urlopen(origin + "/", timeout=0.5)
                self.assertTrue(list(Path(temp).glob("kanvas-server-*.log")))
                # Listener dapat digunakan kembali oleh server lain.
                with server.ThreadingHTTPServer(("127.0.0.1",port),server.Handler):
                    pass
            finally:
                if process.poll() is None:
                    process.terminate()
                    process.wait(timeout=5)


if __name__ == "__main__":
    unittest.main()
