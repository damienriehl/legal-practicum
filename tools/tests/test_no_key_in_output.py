"""Reject Anthropic credential shapes in the public build and tracked files."""
from pathlib import Path
import re
import subprocess

import pytest


ROOT = Path(__file__).resolve().parents[2]
PREFIX = b"-".join((b"sk", b"ant", b""))
ANTHROPIC_KEY = re.compile(PREFIX + rb"[A-Za-z0-9_-]{20,}")


def assert_no_key(content, label):
    # Report only the path. Never print the matching bytes.
    if ANTHROPIC_KEY.search(content):
        pytest.fail(f"Anthropic credential shape in {label}", pytrace=False)


def test_no_anthropic_key_shape_in_public_output_or_tracked_files():
    site = ROOT / "site"
    generated = {path for path in site.rglob("*") if path.is_file()}
    assert generated, "Build site/ before scanning"
    tracked = subprocess.check_output(["git", "ls-files", "-z"], cwd=ROOT)
    paths = {ROOT / name.decode("utf-8", "surrogateescape") for name in tracked.split(b"\0") if name}
    for path in sorted(paths | generated):
        if path.is_symlink():
            target = path.readlink()
            assert_no_key(bytes(target), path.relative_to(ROOT))
        elif path.is_file():
            assert_no_key(path.read_bytes(), path.relative_to(ROOT))


def test_key_shape_scanner_rejects_a_canary():
    canary = PREFIX + b"api03-" + b"X" * 32
    with pytest.raises(pytest.fail.Exception, match="credential shape in canary"):
        assert_no_key(b"credential=" + canary, "canary")
