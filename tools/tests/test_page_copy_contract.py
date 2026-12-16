"""Keep source indentation from rendering as line breaks in page copy."""

import json
import re
import shutil
from pathlib import Path

from test_demo_tour import built_tour  # noqa: F401


COPY_DIR = Path(__file__).resolve().parents[2] / "data" / "copy"


def indented_line_breaks(value, path):
    if isinstance(value, dict):
        for key, child in value.items():
            yield from indented_line_breaks(child, f"{path}.{key}")
    elif isinstance(value, list):
        for index, child in enumerate(value):
            yield from indented_line_breaks(child, f"{path}[{index}]")
    elif isinstance(value, str) and re.search(r"\n[ \t]{2,}", value):
        yield path


def test_page_copy_has_no_indented_line_breaks():
    violations = [
        location
        for path in sorted(COPY_DIR.glob("*.json"))
        for location in indented_line_breaks(json.loads(path.read_text(encoding="utf-8")), path.name)
    ]
    assert not violations, "Indented line breaks in page copy: " + ", ".join(violations)


def test_indented_line_break_canary():
    copy = json.loads(r'{"lines": ["Heading\nSubheading", "Wrapped\n \ttext", "Wrapped\n  text"]}')
    assert list(indented_line_breaks(copy, "canary.json")) == [
        "canary.json.lines[1]",
        "canary.json.lines[2]",
    ]


def tour_copy_violations(site):
    from test_platform_language_contract import ReaderCopyParser

    stray_quote = r"\b\w+\s+['\"‘’“”]\s+[A-Z]\w*\b"
    doubled_space = r"(?<=\S)[^\S\r\n]{2,}(?=\S)"
    garbled = re.compile(f"{stray_quote}|{doubled_space}")
    page_paths = {
        "index.html",
        "adopt/index.html",
        "matters/index.html",
        "matters/m05-dwi-meridian/index.html",
        "chat/index.html",
        "chat/assessment.html",
        "templates/index.html",
        "hours/index.html",
        "record/index.html",
    }
    page_paths.update(p.relative_to(site).as_posix() for p in (site / "demo").rglob("*.html"))
    page_paths.update(p.relative_to(site).as_posix() for p in (site / "faculty").rglob("*.html"))
    violations = []
    for name in sorted(page_paths):
        path = site / name
        parser = ReaderCopyParser()
        parser.feed(path.read_text(encoding="utf-8"))
        violations.extend(f"{name}: {value.strip()[:140]}" for value in parser.words
                          if garbled.search(value))
    return violations


def test_tour_copy_has_no_stray_quotes_or_doubled_spaces(built_tour):
    site, _ = built_tour
    violations = tour_copy_violations(site)
    assert not violations, "Garbled tour copy:\n" + "\n".join(violations)


def test_tour_copy_guard_catches_source_only_narration_and_feedback_edits(monkeypatch):
    import build_site as bs
    from fresh_site_build import build_fresh_site

    original = bs.load_json

    def load_copy(path):
        data = original(path)
        if Path(path) == COPY_DIR / "demo.json":
            data["student"]["steps"]["feedback"]["story"] += " Story  canary."
            data["assessment"]["first_pass"] += " Feedback  canary."
        return data

    monkeypatch.setattr(bs, "load_json", load_copy)
    tmp, site, _ = build_fresh_site("tour-copy-canary-")
    try:
        findings = tour_copy_violations(Path(site))
        assert any(row.startswith("demo/student/feedback/index.html:") for row in findings)
        assert any(row.startswith("chat/assessment.html:") for row in findings)
    finally:
        shutil.rmtree(tmp)
