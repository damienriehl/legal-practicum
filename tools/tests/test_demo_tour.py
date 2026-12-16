"""The public tour's generated routes, navigation, and editable story."""

from collections import defaultdict
from html.parser import HTMLParser
import json
import os
from pathlib import Path
import shutil
import sys
from urllib.parse import parse_qs, urlsplit

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from fresh_site_build import build_fresh_site


STUDENT = ("start-week", "pick-matter", "case-file", "interview", "draft-memo",
           "feedback", "rewrite", "hours-record")
FACULTY = ("plan-course", "class-setup", "grade-submission", "rewrite-cycle",
           "class-standing", "oral-exercise")
PATHS = {"student": STUDENT, "faculty": FACULTY}
SCREENS = {
    "student": (
        ("index.html",), ("matters/index.html",),
        ("matters/m05-dwi-meridian/index.html",), ("chat/index.html",),
        ("templates/index.html",), ("chat/assessment.html",),
        ("chat/assessment.html",), ("hours/index.html", "record/index.html"),
    ),
    "faculty": (
        ("faculty/planner/index.html",), ("faculty/class-setup/index.html",),
        ("faculty/grading/index.html",), ("faculty/grading/index.html",),
        ("faculty/standing/index.html",), ("faculty/oral/index.html",),
    ),
}


class Tags(HTMLParser):
    def __init__(self, file):
        super().__init__()
        self.tags = defaultdict(list)
        self.feed(file.read_text(encoding="utf-8"))

    def handle_starttag(self, tag, attrs):
        self.tags[tag].append(dict(attrs))


@pytest.fixture(scope="module")
def built_tour():
    tmp, site_out, bundle = build_fresh_site("demo-tour-")
    try:
        yield Path(site_out), bundle
    finally:
        shutil.rmtree(tmp)


def test_tour_has_one_entry_and_fourteen_independent_step_pages(built_tour):
    site, _ = built_tour
    expected = {"index.html"} | {
        f"{path}/{step}/index.html" for path, steps in PATHS.items() for step in steps
    }
    assert {p.relative_to(site / "demo").as_posix()
            for p in (site / "demo").rglob("*.html")} == expected
    matrix_path = Path(__file__).resolve().parents[1] / "platform_browser_matrix.json"
    matrix = json.loads(matrix_path.read_text(encoding="utf-8"))
    assert sorted(matrix["tourSteps"]) == sorted("demo/" + step for step in expected - {"index.html"})


def test_plain_links_walk_both_paths_and_reach_the_end_cards(built_tour):
    site, _ = built_tour
    root = site / "demo"
    entry = Tags(root / "index.html")
    starts = {a.get("href") for a in entry.tags["a"]}
    for path, steps in PATHS.items():
        other = next(name for name in PATHS if name != path)
        switch = f"../../{other}/{PATHS[other][0]}/index.html"
        assert f"{path}/{steps[0]}/index.html" in starts
        for i, step in enumerate(steps):
            page = Tags(root / path / step / "index.html")
            links = {a["data-tour-link"]: a["href"] for a in page.tags["a"] if "data-tour-link" in a}
            if i:
                assert links["back"] == f"../{steps[i - 1]}/index.html"
            else:
                assert "back" not in links
            if i + 1 < len(steps):
                assert links["next"] == f"../{steps[i + 1]}/index.html"
            else:
                assert links["next"] == "#tour-end"
                assert any(tag.get("id") == "tour-end" for tag in page.tags["section"])
                assert links["continue"] == switch
                assert links["home"] == links["exit"]
            assert links["switch"] == switch
            assert (root / path / step / links["exit"]).resolve() == (site.parent / "index.html")


def test_step_screens_exist_and_use_embed_queries(built_tour):
    site, _ = built_tour
    for path, steps in PATHS.items():
        for step, screens in zip(steps, SCREENS[path]):
            directory = site / "demo" / path / step
            frames = Tags(directory / "index.html").tags["iframe"]
            destinations = []
            for frame in frames:
                assert frame.get("title")
                address = urlsplit(frame["src"])
                assert not address.scheme and not address.netloc
                assert parse_qs(address.query)["embed"] == ["1"]
                screen = (directory / address.path).resolve()
                assert screen.is_file()
                destinations.append(os.path.relpath(screen, site))
            assert tuple(destinations) == screens
            if path == "faculty":
                assert all("demo-placeholder" in (site / name).read_text() for name in screens)
            if step in ("feedback", "rewrite"):
                assert "demo-placeholder" not in (site / screens[0]).read_text()
                address = urlsplit(frames[0]["src"])
                query = parse_qs(address.query)
                assert query["sample"] == ["1"]
                if step == "rewrite":
                    assert query["rewrite"] == ["1"] and address.fragment == "rewrite"
            if step == "interview":
                assert parse_qs(urlsplit(frames[0]["src"]).query)["sample"] == ["1"]


def test_story_position_and_controls_are_named_copy_leaves(built_tour):
    _, bundle = built_tour
    for path, steps in PATHS.items():
        for i, step in enumerate(steps):
            page = f"demo/{path}/{step}/index.html"
            blocks = [block for block in bundle["pages"][page]
                      if block["source_ref"].startswith("data/copy/demo.json#")]
            refs = {block["json_path"] for block in blocks}
            expected = {f"{path}.steps.{step}.{name}" for name in ("heading", "position", "story")}
            expected |= {"controls.next", "controls.switch", "controls.exit"}
            if i:
                expected.add("controls.back")
            assert expected <= refs
            assert all(block["kind"] == "json_scalar" and "[" not in block["json_path"]
                       for block in blocks)


def test_watch_frames_have_script_free_chrome_targets_and_sample_queries(built_tour):
    site, _ = built_tour
    steps = ("start-week", "pick-matter", "case-file", "interview", "draft-memo", "hours-record")
    for step in steps:
        directory = site / "demo/student" / step
        for frame in Tags(directory / "index.html").tags["iframe"]:
            url = urlsplit(frame["src"])
            assert url.fragment == "demo-watch"
            assert Tags(directory / url.path).tags["body"][0]["id"] == url.fragment
            if step == "hours-record":
                query = parse_qs(url.query)
                assert query["sample"] == query["watch"] == ["1"]


def test_tour_footer_omits_key_line_and_keeps_locked_values(built_tour):
    site, _ = built_tour
    for path in (site / "demo").rglob("*.html"):
        footer = path.read_text(encoding="utf-8").split("<footer", 1)[1].split("</footer>", 1)[0]
        assert "bring your own key" not in footer
        assert footer.count("data-eb-locked ") == 3
    assert "no platform fees; bring your own key." in (site / "index.html").read_text()


def test_memo_and_local_apps_render_from_the_sample_dataset(built_tour):
    site, _ = built_tour
    repo = Path(__file__).resolve().parents[2]
    sample = json.loads((repo / "data/demo/halvard-sample.json").read_text())
    templates = (site / "templates/index.html").read_text()
    assert "Invented student work." in templates
    assert sample["first_pass"]["memo"]["issues"] in templates

    script = (site / "demo/sample-data.js").read_text()
    assert script == (repo / "app/demo/sample-data.js").read_text()
    payload = json.loads(script.split("window.SonstengDemoSample = ", 1)[1].removesuffix(";\n"))
    assert payload == {key: sample[key] for key in ("hours_log", "practice_record")}
    for app in ("hours", "record"):
        tags = Tags(site / app / "index.html").tags
        assert any(tag.get("src") == "../demo/sample-data.js" for tag in tags["script"])
        assert "connect-src 'none'" in next(tag["content"] for tag in tags["meta"]
                                           if tag.get("http-equiv") == "Content-Security-Policy")


def test_served_recording_has_no_internal_comment(built_tour):
    site, _ = built_tour
    recording = json.loads((site / "chat/sample-m05.json").read_text(encoding="utf-8"))
    if "_comment" in recording:
        pytest.fail("The public recording contains internal metadata")


def test_watch_omits_templates_toc_and_handout_stack(built_tour):
    site, _ = built_tour
    page = Tags(site / "templates/index.html")
    for tag, class_name in (("div", "packet-layout"), ("div", "chips"), ("div", "brass-rule")):
        region = next(node for node in page.tags[tag] if class_name in node.get("class", "").split())
        assert "data-demo-omit" in region
    assert any("demo-memo" in node.get("class", "").split() for node in page.tags["section"])


def test_templates_intro_uses_plain_assessment_sentence(built_tour):
    site, _ = built_tour
    templates = (site / "templates/index.html").read_text(encoding="utf-8")
    assert "Each includes a note on assessment and feedback." in templates
