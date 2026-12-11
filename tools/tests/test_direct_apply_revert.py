#!/usr/bin/env python3
r"""Tests for the revert-v1 path of tools/direct_apply_daemon.py.

Two layers:
  * run() ORCHESTRATION — approved reverts are drained FIRST each tick; success
    deploys + resolves 'done' + heartbeats ok; failure resolves 'failed' +
    heartbeats ok:false + alerts (IDs only). All I/O injected (no network/subproc).
  * execute_revert GIT path — exercised against a real throwaway git repo: a clean
    run range reverts to the prior content; an overlapping edit ABORTS cleanly
    (never a partial revert), leaving the tree pristine.

Run:  python3 -m pytest tools/tests/test_direct_apply_revert.py -q
"""

from __future__ import annotations

import datetime
import io
import os
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import direct_apply_daemon as dad  # noqa: E402

NOW = datetime.datetime(2026, 7, 19, 18, 0, 0, tzinfo=datetime.timezone.utc)


def _empty_review():
    return []


def _merged_revert_evidence():
    return {"id":"rq1","batch_id":"revert-rq1","mutation_actor":"slot:john",
        "source_ref":"data/public.json","original_text":"after","new_text":"before",
        "original_hash":"after-hash","new_hash":"before-hash",
        "base_sha":"base","commit_sha":"sha123","generator_id":"generator-v1",
        "mutation_phase":"merged"}


class RevertRecorder:
    """Injected revert side-effects for run() orchestration assertions."""

    def __init__(self, reqs, *, exec_ok=True, deploy_ok=True, detail=None):
        self.reqs = reqs
        self.exec_ok = exec_ok
        self.deploy_ok = deploy_ok
        self.detail = detail or {"id":"rq1","batch_id":"revert-rq1","actor":"slot:john",
            "source_ref":"d","original_text":"after","new_text":"before",
            "original_hash":"after-hash","new_hash":"before-hash",
            "base_sha":"base","commit_sha":"sha123","generator_id":"generator-v1"}
        self.calls = []
        self.resolved = []
        self.heartbeats = []
        self.notified = []
        self.deploy_refusals = []

    def fetch_reverts(self):
        self.calls.append("fetch_reverts")
        return self.reqs

    def revert_exec(self, req):
        self.calls.append(("revert_exec", req["id"]))
        return self.exec_ok, self.detail

    def deploy(self, branch):
        self.calls.append(("deploy", branch))
        return self.deploy_ok, "deploy-tail"

    def deploy_worker(self):
        self.calls.append("deploy_worker")
        return self.deploy_ok, "wrangler-tail"

    def rebuild(self):
        self.calls.append("rebuild")
        return True, ""

    def revert_resolve(self, rid, status):
        self.calls.append(("resolve", rid, status))
        self.resolved.append((rid, status))

    def revert_record(self, evidence, action):
        self.calls.append((action, evidence["id"], evidence["commit_sha"]))
        return {"sent": True, "ok": True}

    def heartbeat(self, ok, applied):
        self.calls.append(("heartbeat", ok))
        self.heartbeats.append({"ok": ok, "applied": applied})
        return {"sent": True}

    def notify(self, ids):
        self.calls.append("notify")
        self.notified.append(list(ids))

    def notify_deploy_refusal(self, status):
        self.calls.append("notify_deploy_refusal")
        self.deploy_refusals.append(status)


def _run_reverts(rec, **kw):
    with tempfile.TemporaryDirectory() as td:
        sp = os.path.join(td, "state.json")
        defaults = dict(
            api_base="https://x/edit/v1", token="tok", branch="feat/canonical-docs",
            now=NOW, state_path=sp, out=io.StringIO(),
            fetch=_empty_review,                       # no accepted suggestions
            do_rebuild=rec.rebuild, do_deploy=rec.deploy,
            heartbeat=rec.heartbeat, notify=rec.notify,
            deploy_guard=lambda _branch: dad.DeployCheckoutStatus(0),
            deploy_refusal_notify=rec.notify_deploy_refusal,
            fetch_reverts=rec.fetch_reverts, revert_exec=rec.revert_exec,
            revert_resolve=rec.revert_resolve, do_deploy_worker=rec.deploy_worker,
            revert_record=rec.revert_record,
            recovery_notify=lambda _kind: None,  # hermetic: never a real ntfy push
        )
        defaults.update(kw)
        return dad.run(**defaults)


class TestRevertOrchestration(unittest.TestCase):
    def test_stale_cached_upstream_fetches_then_diverged_revert_refuses(self):
        evidence = _merged_revert_evidence()
        with tempfile.TemporaryDirectory() as d:
            checkout, _remote, cached_a, remote_b = _stale_remote_fixture(d)
            _git(checkout, "commit", "--allow-empty", "-m", "Local divergent commit")
            local_head = _git(checkout, "rev-parse", "HEAD").stdout.strip()
            rec = RevertRecorder([evidence])
            res = _run_reverts(
                rec, branch="main",
                deploy_guard=lambda branch: dad.checkout_deploy_status(
                    checkout, branch=branch))

            self.assertEqual(res.reason, "deploy_refused")
            status = rec.deploy_refusals[0]
            self.assertEqual(status.reason, "diverged")
            self.assertFalse(status.deployable)
            self.assertNotIn(("revert_exec", "rq1"), rec.calls)
            self.assertFalse(any(
                isinstance(call, tuple) and call[0] == "deploy"
                for call in rec.calls))
            self.assertEqual(
                _git(checkout, "rev-parse", "refs/remotes/origin/main").stdout.strip(),
                remote_b)
            self.assertEqual(
                _git(checkout, "rev-parse", "refs/heads/main").stdout.strip(), local_head)

    def test_stale_cached_upstream_fetch_failure_refuses_revert(self):
        evidence = _merged_revert_evidence()
        with tempfile.TemporaryDirectory() as d:
            checkout, _remote, cached_a, _remote_b = _stale_remote_fixture(d)
            _git(checkout, "remote", "set-url", "origin", os.path.join(d, "missing.git"))
            rec = RevertRecorder([evidence])
            res = _run_reverts(
                rec, branch="main",
                deploy_guard=lambda branch: dad.checkout_deploy_status(
                    checkout, branch=branch))

            self.assertEqual(res.reason, "deploy_refused")
            status = rec.deploy_refusals[0]
            self.assertEqual(status.reason, "fetch_failed")
            self.assertNotEqual(status.fetch_rc, 0)
            self.assertTrue(status.fetch_stderr)
            self.assertLessEqual(len(status.fetch_stderr), dad.FETCH_STDERR_LIMIT)
            self.assertFalse(status.deployable)
            self.assertNotIn(("revert_exec", "rq1"), rec.calls)
            self.assertFalse(any(
                isinstance(call, tuple) and call[0] == "deploy"
                for call in rec.calls))
            self.assertNotIn("deploy_worker", rec.calls)
            self.assertEqual(
                _git(checkout, "rev-parse", "refs/remotes/origin/main").stdout.strip(),
                cached_a)

    def test_clean_stale_checkout_fast_forwards_and_allows_revert(self):
        evidence = {"id": "rq1", "doc": "d", "run_first": "aa", "run_last": "bb"}
        with tempfile.TemporaryDirectory() as d:
            checkout, _remote, _cached_a, remote_b = _stale_remote_fixture(d)
            rec = RevertRecorder([evidence])
            res = _run_reverts(
                rec, branch="main",
                deploy_guard=lambda branch: dad.checkout_deploy_status(
                    checkout, branch=branch))

            self.assertEqual(_git(checkout, "rev-parse", "HEAD").stdout.strip(), remote_b)
            self.assertIn(("revert_exec", "rq1"), rec.calls)
            self.assertIn(("complete", "rq1", "sha123"), rec.calls)
            self.assertEqual(res.reason, "no_accepted")
            self.assertEqual(rec.deploy_refusals, [])
            self.assertIn(("deploy", "main"), rec.calls)
            self.assertIn("deploy_worker", rec.calls)

    def test_selected_branch_is_fetched_and_compared_for_revert(self):
        selected = "release/env-selected"
        evidence = _merged_revert_evidence()
        with tempfile.TemporaryDirectory() as d:
            checkout, remote, cached_a, remote_b = _stale_remote_fixture(
                d, branch=selected)
            remote_name = "deploy-upstream"
            merge_ref = "refs/heads/releases/canonical"
            tracking_ref = "refs/remotes/deploy-upstream/releases/canonical"
            _git(remote, "update-ref", merge_ref, remote_b)
            _git(checkout, "remote", "rename", "origin", remote_name)
            _git(checkout, "config", "branch.%s.merge" % selected, merge_ref)
            _git(checkout, "update-ref", tracking_ref, cached_a)
            _git(checkout, "commit", "--allow-empty", "-m", "Local divergent commit")
            local_head = _git(checkout, "rev-parse", "HEAD").stdout.strip()
            git_calls = []
            fetch_calls = []

            def git(args):
                git_calls.append(args)
                return dad._git(args, checkout)

            def fetch(args):
                fetch_calls.append(args)
                return dad._fetch_git(args, checkout)

            rec = RevertRecorder([evidence])
            res = _run_reverts(
                rec, branch=selected,
                deploy_guard=lambda branch: dad.checkout_deploy_status(
                    checkout, branch=branch, git=git, fetch=fetch))

            self.assertEqual(res.reason, "deploy_refused")
            self.assertEqual(fetch_calls, [[
                "fetch", "--no-tags", "--no-prune", remote_name,
                merge_ref + ":" + tracking_ref,
            ]])
            self.assertIn([
                "rev-list", "--count",
                "refs/heads/release/env-selected.."
                "refs/remotes/deploy-upstream/releases/canonical",
            ], git_calls)
            self.assertEqual(rec.deploy_refusals[0].reason, "diverged")
            self.assertEqual(_git(checkout, "rev-parse", "HEAD").stdout.strip(), local_head)
            self.assertEqual(_git(checkout, "rev-parse", tracking_ref).stdout.strip(), remote_b)
            self.assertNotIn(("revert_exec", "rq1"), rec.calls)
            self.assertNotIn(("deploy", selected), rec.calls)
            self.assertNotIn(("complete", "rq1", "sha123"), rec.calls)

    def test_approved_revert_executes_deploys_resolves_done(self):
        rec = RevertRecorder([{"id": "rq1", "doc": "d", "run_first": "aa", "run_last": "bb"}])
        res = _run_reverts(rec)
        self.assertEqual(res.reason, "no_accepted")  # no suggestions this tick
        self.assertIn(("revert_exec", "rq1"), rec.calls)
        self.assertIn("rebuild", rec.calls)   # map regenerates BEFORE any deploy
        self.assertIn(("deploy", "feat/canonical-docs"), rec.calls)
        # The WORKER must redeploy too: a revert changes the editable-block map
        # (a restored block re-enters the allowlist), and a stale worker bundle
        # rejects edits against it — caught live on 2026-07-28 (U4 cycle).
        self.assertIn("deploy_worker", rec.calls)
        self.assertIn(("record", "rq1", "sha123"), rec.calls)
        self.assertIn(("complete", "rq1", "sha123"), rec.calls)
        self.assertEqual(rec.heartbeats[0], {"ok": True, "applied": 0})
        self.assertEqual(rec.notified, [])

    def test_recorded_merged_revert_resumes_deploy_without_second_git_revert(self):
        evidence = _merged_revert_evidence()
        rec = RevertRecorder([evidence])
        _run_reverts(rec)
        self.assertNotIn(("revert_exec", "rq1"), rec.calls)
        self.assertIn(("record", "rq1", "sha123"), rec.calls)
        self.assertIn(("complete", "rq1", "sha123"), rec.calls)

    def test_each_guard_refusal_keeps_merged_revert_retryable(self):
        evidence = _merged_revert_evidence()
        for refusal in (dad.DeployCheckoutStatus(7), dad.DeployCheckoutStatus()):
            with self.subTest(reason=refusal.reason):
                refused = RevertRecorder([evidence])
                first = _run_reverts(
                    refused, deploy_guard=lambda _branch: refusal)

                self.assertEqual(first.reason, "deploy_refused")
                self.assertNotIn(("revert_exec", "rq1"), refused.calls)
                self.assertFalse(any(call[0] in {"record", "complete", "resolve"}
                                     for call in refused.calls
                                     if isinstance(call, tuple)))
                self.assertFalse(any(isinstance(call, tuple) and call[0] == "deploy"
                                     for call in refused.calls))
                self.assertNotIn("deploy_worker", refused.calls)
                self.assertEqual(refused.deploy_refusals, [refusal])

                resumed = RevertRecorder([evidence])
                second = _run_reverts(resumed)

                self.assertEqual(second.reason, "no_accepted")
                self.assertNotIn(("revert_exec", "rq1"), resumed.calls)
                self.assertIn(("record", "rq1", "sha123"), resumed.calls)
                self.assertIn(("complete", "rq1", "sha123"), resumed.calls)

    def test_revert_exec_failure_resolves_failed_and_alerts_ids_only(self):
        rec = RevertRecorder([{"id": "rq2", "doc": "d", "run_first": "aa", "run_last": "bb"}],
                             exec_ok=False, detail="revert_conflict")
        _run_reverts(rec)
        self.assertIn(("rq2", "failed"), rec.resolved)
        self.assertEqual(rec.heartbeats[0], {"ok": False, "applied": 0})
        self.assertEqual(rec.notified, [["rq2"]])
        # A failed revert never triggers the deploy step.
        self.assertNotIn(("deploy", "feat/canonical-docs"), rec.calls)
        self.assertNotIn("deploy_worker", rec.calls)

    def test_deploy_failure_keeps_journaled_revert_retryable_and_alerts(self):
        rec = RevertRecorder([{"id": "rq3", "doc": "d", "run_first": "aa", "run_last": "bb"}],
                             deploy_ok=False)
        _run_reverts(rec)
        self.assertIn(("deploy", "feat/canonical-docs"), rec.calls)
        self.assertNotIn(("rq3", "failed"), rec.resolved)
        self.assertEqual(rec.heartbeats[0], {"ok": False, "applied": 0})
        self.assertEqual(rec.notified, [["rq3"]])

    def test_no_reverts_no_revert_side_effects(self):
        rec = RevertRecorder([])
        _run_reverts(rec)
        self.assertEqual(rec.resolved, [])
        self.assertEqual(rec.notified, [])
        # No revert executed/deployed; the only heartbeat is the normal no-accepted
        # tick's ok:true (fetch_reverts ran, found nothing).
        self.assertNotIn(("revert_exec", "rq1"), rec.calls)
        self.assertFalse(any(isinstance(c, tuple) and c[0] == "deploy" for c in rec.calls))


# --------------------------------------------------------------------------- #
# execute_revert — real git repo (the authoritative revert logic)
# --------------------------------------------------------------------------- #
def _git(td, *args):
    return subprocess.run(["git", *args], cwd=td, check=True, capture_output=True, text=True)


def _init_repo(td):
    _git(td, "init", "-q")
    _git(td, "config", "user.email", "t@t")
    _git(td, "config", "user.name", "t")
    os.makedirs(os.path.join(td, "data"))


def _write_commit(td, path, content, msg):
    with open(os.path.join(td, path), "w") as f:
        f.write(content)
    _git(td, "add", "-A")
    _git(td, "commit", "-q", "-m", msg)
    return _git(td, "rev-parse", "HEAD").stdout.strip()


def _stale_remote_fixture(root, branch="main"):
    """Local checkout/cache stay at A while a bare upstream advances to B."""
    remote = os.path.join(root, "remote.git")
    seed = os.path.join(root, "seed")
    checkout = os.path.join(root, "checkout")
    writer = os.path.join(root, "writer")
    _git(root, "init", "-q", "--bare", remote)
    _git(root, "init", "-q", seed)
    _git(seed, "config", "user.email", "test@example.invalid")
    _git(seed, "config", "user.name", "Test")
    _git(seed, "commit", "--allow-empty", "-q", "-m", "A")
    _git(seed, "branch", "-m", branch)
    _git(seed, "remote", "add", "origin", remote)
    _git(seed, "push", "-q", "-u", "origin", branch)
    _git(root, "clone", "-q", "--shared", "--branch", branch, remote, checkout)
    _git(root, "clone", "-q", "--shared", "--branch", branch, remote, writer)
    # The checkout makes local commits in tests; do not depend on a global git identity.
    _git(checkout, "config", "user.email", "test@example.invalid")
    _git(checkout, "config", "user.name", "Test")
    _git(writer, "config", "user.email", "test@example.invalid")
    _git(writer, "config", "user.name", "Test")
    local_a = _git(checkout, "rev-parse", "refs/heads/" + branch).stdout.strip()
    cached_a = _git(
        checkout, "rev-parse", "refs/remotes/origin/" + branch).stdout.strip()
    _git(writer, "commit", "--allow-empty", "-q", "-m", "B")
    remote_b = _git(writer, "rev-parse", "HEAD").stdout.strip()
    _git(writer, "push", "-q", "origin", branch)
    assert local_a == cached_a and remote_b != local_a
    return checkout, remote, local_a, remote_b


class TestExecuteRevertGit(unittest.TestCase):
    def setUp(self):
        # execute_revert's default lock is in the real checkout, independent of
        # repo_root. Keep real flock behavior, but isolate each test's lock.
        lock_dir = tempfile.TemporaryDirectory()
        self.addCleanup(lock_dir.cleanup)
        real_apply_lock = dad.apply_lock
        lock_patch = patch.object(
            dad, "apply_lock",
            lambda: real_apply_lock(os.path.join(lock_dir.name, "apply.lock")),
        )
        lock_patch.start()
        self.addCleanup(lock_patch.stop)

    def test_clean_run_range_reverts_to_prior_content(self):
        with tempfile.TemporaryDirectory() as td:
            _init_repo(td)
            _write_commit(td, "data/foo.txt", "v0\n", "base")
            first = _write_commit(td, "data/foo.txt", "v1\n", "apply: batch b1")
            last = _write_commit(td, "data/foo.txt", "v2\n", "apply: batch b2")
            req = {"id": "rq", "doc": "data/foo.txt", "run_first": first, "run_last": last}
            ok, detail = dad.execute_revert(
                req, repo_root=td, do_rebuild=lambda: (True, ""), do_history=lambda: (True, ""),
                generator=lambda _root: "generator-test")
            self.assertTrue(ok, detail)
            self.assertEqual(detail["original_text"], "v2\n")
            self.assertEqual(detail["new_text"], "v0\n")
            self.assertEqual(detail["commit_sha"], _git(td, "rev-parse", "HEAD").stdout.strip())
            self.assertTrue(detail["generator_id"])
            retry_ok, retry_detail = dad.execute_revert(
                req, repo_root=td, do_rebuild=lambda: (True, ""), do_history=lambda: (True, ""),
                generator=lambda _root: "generator-test")
            self.assertTrue(retry_ok)
            self.assertEqual(retry_detail, detail)
            self.assertEqual(_git(td, "rev-list", "--count", "HEAD").stdout.strip(), "4")
            with open(os.path.join(td, "data/foo.txt")) as f:
                self.assertEqual(f.read(), "v0\n")
            # A real revert commit landed (build_history classifies it as kind=revert).
            subj = _git(td, "log", "-1", "--pretty=%s").stdout.strip()
            self.assertTrue(subj.startswith("revert(history):"))

    def test_overlapping_edit_aborts_never_partial(self):
        with tempfile.TemporaryDirectory() as td:
            _init_repo(td)
            _write_commit(td, "data/foo.txt", "line\n", "base")
            first = _write_commit(td, "data/foo.txt", "line-A\n", "apply: batch b1")
            # A later edit to the SAME line, NOT in the revert range -> conflict.
            _write_commit(td, "data/foo.txt", "line-B\n", "apply: batch b2")
            head_before = _git(td, "rev-parse", "HEAD").stdout.strip()
            req = {"id": "rq", "doc": "data/foo.txt", "run_first": first, "run_last": first}
            ok, detail = dad.execute_revert(
                req, repo_root=td, do_rebuild=lambda: (True, ""), do_history=lambda: (True, ""))
            self.assertFalse(ok)
            self.assertEqual(detail, "revert_conflict")
            # Tree pristine: HEAD unmoved, working tree clean, content untouched.
            self.assertEqual(_git(td, "rev-parse", "HEAD").stdout.strip(), head_before)
            self.assertEqual(_git(td, "status", "--porcelain").stdout.strip(), "")
            with open(os.path.join(td, "data/foo.txt")) as f:
                self.assertEqual(f.read(), "line-B\n")

    def test_multibyte_evidence_over_byte_limit_aborts_before_commit(self):
        with tempfile.TemporaryDirectory() as td:
            _init_repo(td)
            _write_commit(td, "data/foo.txt", "é" * 70000, "base")
            first = _write_commit(td, "data/foo.txt", "short\n", "apply: batch b1")
            head_before = _git(td, "rev-parse", "HEAD").stdout.strip()
            req = {"id":"rq-multibyte","doc":"data/foo.txt",
                   "run_first":first,"run_last":first}
            ok, detail = dad.execute_revert(
                req,repo_root=td,do_rebuild=lambda: (True,""),
                do_history=lambda: (True,""),generator=lambda _root:"generator-test")
            self.assertFalse(ok)
            self.assertEqual(detail,"revert_evidence_unavailable")
            self.assertEqual(_git(td,"rev-parse","HEAD").stdout.strip(),head_before)
            self.assertEqual(_git(td,"status","--porcelain").stdout.strip(),"")

    def test_dirty_tree_refuses(self):
        with tempfile.TemporaryDirectory() as td:
            _init_repo(td)
            first = _write_commit(td, "data/foo.txt", "v1\n", "apply: batch b1")
            with open(os.path.join(td, "data/foo.txt"), "w") as f:
                f.write("uncommitted\n")
            req = {"id": "rq", "doc": "data/foo.txt", "run_first": first, "run_last": first}
            ok, detail = dad.execute_revert(
                req, repo_root=td, do_rebuild=lambda: (True, ""), do_history=lambda: (True, ""))
            self.assertFalse(ok)
            self.assertEqual(detail, "tree_not_clean")


if __name__ == "__main__":
    unittest.main()


class TestRevertCompletionEvidence(unittest.TestCase):
    def test_shared_worker_contract_fixture_matches_producer(self):
        import json
        from pathlib import Path
        fixture = json.loads((Path(__file__).parent / "fixtures" /
                              "revert-review-revision.json").read_text())
        detail = {"id": "revert-no-review", "source_ref": "data/copy/home.json#lead",
                  "original_text": "Before", "new_text": "After", "commit_sha": "dev-2"}
        self.assertEqual(dad.revert_review_revision(detail, "prod-1"), fixture)

    def test_worker_contract_on_new_and_resumed_revert(self):
        for resumed in (False, True):
            req = _merged_revert_evidence()
            if not resumed:
                req.pop("mutation_phase")
            rec = RevertRecorder([req])
            seen = []

            def record(detail, action):
                if action == "record":
                    return {"sent": True, "prod_base": "worker-production"}
                revision = detail.get("review_revision")
                self.assertIsNotNone(revision)
                for key in ("id", "source_ref", "source_revision", "prod_base",
                            "commit_sha", "original_hash", "proposed_hash",
                            "original_text", "proposed_text"):
                    self.assertIsInstance(revision[key], str)
                    self.assertTrue(revision[key])
                self.assertEqual(revision["prod_base"], "worker-production")
                self.assertEqual(revision["commit_sha"], detail["commit_sha"])
                self.assertEqual(revision["suggestion_ids"], [])
                self.assertTrue(revision["operations"])
                for op in revision["operations"]:
                    for key in ("source_ref", "source_revision", "prod_base"):
                        self.assertEqual(op[key], revision[key])
                seen.append(revision)
                return {"sent": True}

            self.assertEqual(_run_reverts(rec, revert_record=record).reason, "no_accepted")
            self.assertEqual(len(seen), 1)

    def test_refusal_is_durable_and_flush_runs_with_request_still_approved(self):
        with tempfile.TemporaryDirectory() as td:
            state_path = os.path.join(td, "state.json")
            for tick in range(2):
                rec = RevertRecorder([_merged_revert_evidence()])
                flushed = []
                result = _run_reverts(rec, state_path=state_path,
                    fetch=lambda: [{"id": "accepted-1", "status": "accepted"}],
                    apply_engine=lambda bid: (flushed.append(bid) or 0, ""),
                    revert_record=lambda detail, action: ({"sent": True} if action == "record"
                        else {"sent": False, "ok": False, "reason": "missing_revision_evidence"}))
                self.assertTrue(flushed)
                self.assertEqual(rec.resolved, [])
                if not tick:
                    self.assertEqual(rec.notified, [["rq1"]])
                failure = dad.load_state(state_path)["revert_completion_failures"]["rq1"]
                self.assertEqual(failure["reason"], "missing_revision_evidence")
                self.assertEqual(failure["commit_sha"], "sha123")
                if tick:
                    self.assertNotIn(("revert_exec", "rq1"), rec.calls)
                    self.assertNotIn("deploy_worker", rec.calls)

    def test_transport_failure_retries_merged_evidence_next_tick(self):
        with tempfile.TemporaryDirectory() as td:
            sp = os.path.join(td, "state.json")
            for sent in (False, True):
                rec = RevertRecorder([_merged_revert_evidence()])
                result = _run_reverts(rec, state_path=sp,
                    revert_record=lambda detail, action: ({"sent": True, "prod_base": "prod"}
                        if action == "record" else {"sent": sent, "reason": "URLError"}))
                self.assertEqual(result.reason, "no_accepted" if sent else "revert_deploy_failed")
                self.assertNotIn(("revert_exec", "rq1"), rec.calls)
                self.assertIn("deploy_worker", rec.calls)
                self.assertNotIn("rq1", dad.load_state(sp).get("revert_completion_failures", {}))


class TestRevertRecordErrors(unittest.TestCase):
    def test_http_refusal_preserves_worker_reason_but_server_errors_retry(self):
        import urllib.error
        for status in (409, 429, 503):
            error = urllib.error.HTTPError("https://x", status, "error", {},
                io.BytesIO(b'{"ok":false,"reason":"validation_error"}'))
            with patch.object(dad.urllib.request, "urlopen", side_effect=error):
                result = dad.record_revert_mutation("https://x", "token", {}, "complete")
            self.assertFalse(result["sent"])
            if status == 409:
                self.assertIs(result["ok"], False)
                self.assertEqual(result["reason"], "validation_error")
            else:
                self.assertIsNone(result["ok"])

    def test_timeout_remains_retryable(self):
        with patch.object(dad.urllib.request, "urlopen", side_effect=TimeoutError):
            result = dad.record_revert_mutation("https://x", "token", {}, "complete")
        self.assertFalse(result["sent"])
        self.assertNotIn("ok", result)
