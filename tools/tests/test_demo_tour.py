"""The public tour's generated routes, navigation, and editable story."""

from collections import defaultdict
from html.parser import HTMLParser
import json
import os
import re
from pathlib import Path
import shutil
import sys
from urllib.parse import parse_qs, urlsplit
from unittest.mock import patch

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from fresh_site_build import build_fresh_site


def test_tour_spacing_uses_defined_theme_tokens():
    repo = Path(__file__).resolve().parents[2]
    tour = (repo / "app/demo/tour.css").read_text()
    theme = (repo / "site/platform/assets/theme.css").read_text()
    used = set(re.findall(r"var\((--sp-[\w-]+)", tour))
    defined = set(re.findall(r"(--sp-[\w-]+)\s*:", theme))
    assert used <= defined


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


def assert_hidden_target(page, name):
    """A frame's fragment target has no box, so it cannot scroll the page that frames it."""
    targets = [attrs for nodes in page.tags.values() for attrs in nodes if attrs.get("id") == name]
    assert len(targets) == 1 and "hidden" in targets[0]
    assert page.tags["span"].count(targets[0]) == 1


class Navigations(HTMLParser):
    """Collect each tour navigation's attributes and links, plus the tags around them."""

    def __init__(self, file):
        super().__init__()
        self.order = []
        self.navs = []
        self.labels = {}
        self._nav = self._label = None
        self.feed(file.read_text(encoding="utf-8"))

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == "nav" and "demo-controls" in attrs.get("class", "").split():
            self._nav = {"attrs": attrs, "links": []}
            self.navs.append(self._nav)
            self.order.append("nav")
        elif tag == "iframe":
            self.order.append("iframe")
        elif tag == "a" and self._nav is not None:
            self._nav["links"].append((attrs["data-tour-link"], attrs["href"]))
        if attrs.get("id") == "tour-after-label":
            self._label = attrs
            self.labels[attrs["id"]] = ""

    def handle_data(self, data):
        if self._label is not None:
            self.labels[self._label["id"]] += data

    def handle_endtag(self, tag):
        if tag == "nav":
            self._nav = None
        self._label = None


@pytest.fixture(scope="module")
def built_tour_with_editor_markup():
    import build_site

    markup = {}
    build_editor_map = build_site.build_editor_map

    def capture(*args, **kwargs):
        # The published pages have their source annotations stripped.
        root = Path(build_site.OUT) / "demo"
        for file in root.glob("*/*/index.html"):
            markup[file.relative_to(root).as_posix()] = file.read_text(encoding="utf-8")
        return build_editor_map(*args, **kwargs)

    with patch.object(build_site, "build_editor_map", capture):
        tmp, site_out, bundle = build_fresh_site("demo-tour-")
    try:
        yield Path(site_out), bundle, markup
    finally:
        shutil.rmtree(tmp)


@pytest.fixture(scope="module")
def built_tour(built_tour_with_editor_markup):
    site, bundle, _ = built_tour_with_editor_markup
    return site, bundle


@pytest.mark.parametrize("step_page", [
    f"{persona}/{step}/index.html" for persona, steps in PATHS.items() for step in steps
])
def test_guide_appends_candidates_without_shifting_existing_editor_positions(
        built_tour_with_editor_markup, step_page):
    from build_site import _BlockWalker

    _, bundle, markup = built_tour_with_editor_markup
    page = markup[step_page]
    dialog = re.search(
        r'<div [^>]*\bdata-guide(?=[\s>]).*?'
        r'<div [^>]*\bdata-guide-highlight(?=[\s>])[^>]*></div>', page, re.S)
    assert dialog is not None
    without_guide = page[:dialog.start()] + page[dialog.end():]
    without_guide, removed = re.subn(
        r'<(?P<tag>\w+)\b[^>]*\bdata-guide-(?:label|open)(?=[\s>])[^>]*>[^<]*</(?P=tag)>',
        '', without_guide)
    assert removed == 2

    def candidates(html):
        walker = _BlockWalker()
        walker.feed(html)
        return walker.candidates

    existing = candidates(without_guide)
    new = candidates("<main>" + dialog.group() + "</main>")
    assert new and candidates(page) == existing + new
    assert page.index('class="demo-after"') < dialog.start() < page.index("</main>")
    blocks = bundle["pages"]["demo/" + step_page]
    assert [(block["index"], block["source_ref"]) for block in blocks
            if block["index"] < len(existing)] == [
        (index, candidate["ebsrc"]) for index, candidate in enumerate(existing)
        if candidate["ebsrc"]
    ]
    assert all(block["source_ref"].startswith("data/copy/demo.json#guide.")
               for block in blocks if block["index"] >= len(existing))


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


def test_each_step_repeats_its_navigation_after_the_screens(built_tour):
    site, bundle = built_tour
    repo = Path(__file__).resolve().parents[2]
    copy = json.loads((repo / "data/copy/demo.json").read_text(encoding="utf-8"))["controls"]
    assert copy["label_after"] and copy["label_after"] != copy["label"]
    for path, steps in PATHS.items():
        for i, step in enumerate(steps):
            rel = f"demo/{path}/{step}/index.html"
            page = Navigations(site / rel)
            lead, after = page.navs
            assert page.order == ["nav"] + ["iframe"] * (len(page.order) - 2) + ["nav"]
            assert [action for action, _ in after["links"]] == (
                ["back"] * bool(i) + ["next", "switch", "exit"])
            assert after["links"] == lead["links"]
            assert lead["attrs"]["aria-label"] == copy["label"]
            assert after["attrs"]["aria-labelledby"] == "tour-after-label"
            assert page.labels["tour-after-label"] == copy["label_after"]
            blocks = [block for block in bundle["pages"][rel]
                      if block["source_ref"] == "data/copy/demo.json#controls.label_after"]
            assert len(blocks) == 1 and blocks[0]["kind"] == "json_scalar"
            assert blocks[0]["json_path"] == "controls.label_after"
            # A page registers each leaf once: the repeated links render the same copy read-only.
            for action, _ in after["links"]:
                ref = "data/copy/demo.json#controls." + action
                assert sum(block["source_ref"] == ref for block in bundle["pages"][rel]) == 1


def test_control_labels_record_one_editable_reach_entry_per_page(built_tour):
    _, bundle = built_tour
    steps = [f"demo/{path}/{step}/index.html" for path, names in PATHS.items() for step in names]
    for action in ("next", "switch", "exit", "back"):
        reach = bundle["occurrences"]["data/copy/demo.json#controls." + action]
        pages = [item["page"] for item in reach]
        assert len(pages) == len(set(pages)), action
        assert all(isinstance(item["index"], int) for item in reach), action
        firsts = {f"demo/{path}/{names[0]}/index.html" for path, names in PATHS.items()}
        assert set(pages) == set(steps) - (firsts if action == "back" else set())
        for item in reach:
            block = next(b for b in bundle["pages"][item["page"]] if b["index"] == item["index"])
            assert block["source_ref"].endswith("#controls." + action)


def test_page_only_control_override_renders_in_both_navigations(monkeypatch):
    import build_site as bs

    page = "demo/student/rewrite/index.html"
    shared = "data/copy/demo.json#controls.next"
    override = "data/copy/demo.json#overrides.aaaaaaaaaaaaaaaa.value"
    load = bs.load_json

    def with_override(path):
        doc = load(path)
        if os.path.normpath(path).endswith(os.path.join("copy", "demo.json")):
            doc = dict(doc, overrides={"aaaaaaaaaaaaaaaa": {
                "intent": "deliberate_page_override", "page": page,
                "shared_source_ref": shared, "value": "See the hours"}})
        return doc

    monkeypatch.setattr(bs, "load_json", with_override)
    tmp, site_out, bundle = build_fresh_site("demo-override-")
    try:
        site = Path(site_out)

        def next_labels(rel):
            text = (site / rel).read_text(encoding="utf-8")
            return [chunk.split(">", 1)[1].split("</a>", 1)[0]
                    for chunk in text.split('data-tour-link="next"')[1:]]

        assert next_labels(page) == ["See the hours", "See the hours"]
        assert next_labels("demo/student/feedback/index.html") == ["Next", "Next"]
        assert [item for item in bundle["occurrences"][override]] == [
            {"page": page, "index": next(b["index"] for b in bundle["pages"][page]
                                         if b["source_ref"] == override)}]
        assert page not in {item["page"] for item in bundle["occurrences"][shared]}
    finally:
        shutil.rmtree(tmp)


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
                address = urlsplit(frames[0]["src"])
                query = parse_qs(address.query)
                if step != "class-standing":
                    assert query["watch"] == ["1"]
                else:
                    assert "watch" not in query
                assert "demo-placeholder" not in (site / screens[0]).read_text()
                if step == "rewrite-cycle":
                    assert query["rewrite"] == ["1"]
                    assert address.fragment == "demo-rewrite"
                else:
                    assert address.fragment == "demo-watch"
            if step in ("feedback", "rewrite"):
                assert "demo-placeholder" not in (site / screens[0]).read_text()
                address = urlsplit(frames[0]["src"])
                query = parse_qs(address.query)
                assert query["sample"] == ["1"]
                if step == "rewrite":
                    assert query["rewrite"] == ["1"] and address.fragment == "demo-rewrite"
                    assert_hidden_target(Tags(directory / address.path), address.fragment)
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
            expected |= {"controls.next", "controls.switch", "controls.exit", "controls.label_after"}
            if i:
                expected.add("controls.back")
            assert expected <= refs
            assert all(block["kind"] == "json_scalar" and "[" not in block["json_path"]
                       for block in blocks)


def test_demo_copy_has_no_unused_leaves(built_tour):
    _, bundle = built_tour
    repo = Path(__file__).resolve().parents[2]
    copy = json.loads((repo / "data/copy/demo.json").read_text())

    def leaves(tree, prefix=""):
        for key, value in tree.items():
            path = prefix + key
            if isinstance(value, dict):
                yield from leaves(value, path + ".")
            else:
                yield path

    mapped = {ref.split("#", 1)[1] for ref in bundle["occurrences"]
              if ref.startswith("data/copy/demo.json#")}
    # Navigation and frame labels are attributes. Feedback renders outside the editor.
    attribute_labels = {"controls.label", "screens.hours", "screens.record"}
    template = (repo / "app/chat/assessment.html").read_text()
    generated = {"heading", "sample_notice", "thresholds", "original_memo", "rewritten_memo",
                 "omitted_headings", "first_pass_cards", "rewrite_cards",
                 "try_memo", "try_headings", "try_maximum"}
    assessment_slots = set(re.findall(r"\{\{([a-z_]+)\}\}", template)) - generated
    card_slots = {"score", "competent", "developing", "rewrite_open", "rewrite_closed",
                  "evidence", "feedback"}
    feedback = {"screens.assessment"} | {"assessment." + key for key in assessment_slots | card_slots}
    locked = {"guide.label", "guide.reopen"}
    assert set(leaves(copy)) == mapped | attribute_labels | feedback | locked


def test_watch_frames_have_script_free_chrome_targets_and_sample_queries(built_tour):
    site, _ = built_tour
    steps = ("start-week", "pick-matter", "case-file", "interview", "draft-memo", "feedback",
             "rewrite", "hours-record")
    for step in steps:
        directory = site / "demo/student" / step
        for frame in Tags(directory / "index.html").tags["iframe"]:
            url = urlsplit(frame["src"])
            assert url.fragment == ("demo-rewrite" if step == "rewrite" else "demo-watch")
            screen = Tags(directory / url.path)
            assert "id" not in screen.tags["body"][0]
            assert_hidden_target(screen, url.fragment)
            if step == "hours-record":
                query = parse_qs(url.query)
                assert query["sample"] == query["watch"] == ["1"]
    css = (site / "demo/tour.css").read_text(encoding="utf-8")
    guards = [line for line in css.splitlines() if ":not(.demo-context-checked):has(" in line]
    assert len(guards) == 8
    assert all("#demo-watch:target" in line and "#demo-rewrite:target" in line for line in guards)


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
        assert "data-try-reveal" in region
    assert any("demo-memo" in node.get("class", "").split() for node in page.tags["section"])


def test_templates_intro_uses_plain_assessment_sentence(built_tour):
    site, _ = built_tour
    templates = (site / "templates/index.html").read_text(encoding="utf-8")
    assert "Each includes a note on assessment and feedback." in templates


def test_comment_form_on_all_fourteen_steps(built_tour):
    site, bundle = built_tour
    pages = [(f"demo/{path}/{step}/index.html", step) for path, steps in PATHS.items()
             for step in steps]
    assert sorted(bundle.get("demo_steps", [])) == sorted(step for _, step in pages)
    for rel, step in pages:
        page = Tags(site / rel)
        assert len([details for details in page.tags["details"]
                    if details.get("id") == "tour-comments"]) == 1
        [form] = [form for form in page.tags["form"] if form.get("data-reviewer-comments") == step]
        assert "hidden" in form
        [text] = [field for field in page.tags["textarea"] if field.get("name") == "text"]
        assert text["maxlength"] == "1000" and "required" in text
        [name] = [field for field in page.tags["input"] if field.get("name") == "name"]
        assert name["maxlength"] == "80" and "required" not in name
        assert '<span data-comment-remaining>1,000</span>' in (site / rel).read_text()


def test_comment_script_off_message_and_end_links(built_tour):
    site, _ = built_tour
    for path, steps in PATHS.items():
        for step in steps:
            markup = (site / "demo" / path / step / "index.html").read_text()
            assert "Sending a comment needs JavaScript." in markup
            assert "A comment form is planned for this tour." not in markup
        last = Tags(site / "demo" / path / steps[-1] / "index.html")
        assert any(link.get("href") == "#tour-comments" for link in last.tags["a"])


def test_comment_copy_has_one_editor_entry_per_leaf_on_each_step(built_tour):
    _, bundle = built_tour
    repo = Path(__file__).resolve().parents[2]
    copy = json.loads((repo / "data/copy/demo.json").read_text())["comments"]
    for path, steps in PATHS.items():
        for step in steps:
            page = f"demo/{path}/{step}/index.html"
            refs = [block["json_path"] for block in bundle["pages"][page]
                    if block["source_ref"].startswith("data/copy/demo.json#comments.")]
            expected = {"comments." + leaf for leaf in copy if leaf != "end_link"}
            if step == steps[-1]:
                expected.add("comments.end_link")
            assert len(refs) == len(expected)
            assert set(refs) == expected


def test_comment_script_never_uses_browser_storage(built_tour):
    site, _ = built_tour
    script = (site / "demo/reviewer-comments.js").read_text()
    assert not re.search(r"\b(?:localStorage|sessionStorage|cookie|cookieStore|indexedDB)\b", script)


def test_try_controls_are_server_rendered_only_on_interactive_steps(built_tour):
    site, bundle = built_tour
    for who, steps in PATHS.items():
        for step in steps:
            rel = f"demo/{who}/{step}/index.html"
            page = Tags(site / rel)
            controls = [node for node in page.tags["a"] if "data-try-open" in node]
            returns = [node for node in page.tags["a"] if "data-try-back" in node]
            supported = step not in {"rewrite", "class-standing"}
            ai = step in {"interview", "feedback"}
            assert len(controls) == len(returns) == supported, step
            refs = [block["source_ref"] for block in bundle["pages"][rel]]
            stories = [node for node in page.tags["p"] if "data-try-story" in node]
            assert len(stories) == supported
            if supported:
                assert controls[0]["href"] == "?try=1"
                assert ("hidden" in controls[0]) == ai
                assert "hidden" in returns[0]
                assert "hidden" in stories[0]
                watch, = [node for node in page.tags["p"] if "data-watch-story" in node]
                assert "hidden" not in watch
                story_ref = "data/copy/demo.json#try_mode.story." + (step if ai else "local")
                assert "data-page-copy" in stories[0]
                assert refs.count(story_ref) == 1
                assert refs.count("data/copy/demo.json#try_mode.open") == 1
                assert refs.count("data/copy/demo.json#try_mode.back") == 1
                if ai:
                    quick = "quick_check_feedback" if step == "feedback" else "quick_check"
                    other_quick = "quick_check" if step == "feedback" else "quick_check_feedback"
                    assert f"data/copy/demo.json#try_mode.{other_quick}" not in refs
                    wrapper, = [node for node in page.tags["div"] if "data-try-controls" in node]
                    assert wrapper["data-try-step"] == step
                    refresh, = [node for node in page.tags["button"] if "data-try-refresh" in node]
                    assert "hidden" in refresh and "data-page-copy" in refresh
                    expected = {"check_timeout"}
                    if step == "interview":
                        expected |= {"reply_unavailable", "turn_pending", "reconnect", "debrief_expired", "fresh_interview"}
                    else:
                        expected |= {"feedback_slow", "feedback_read"}
                    recovery = [node for node in page.tags["p"] if "data-try-copy" in node]
                    assert {node["data-try-copy"] for node in recovery} == expected
                    assert all("hidden" in node and "data-page-copy" in node for node in recovery)
                    for name in ("limit", "recorded", "refresh", quick, *expected):
                        assert refs.count(f"data/copy/demo.json#try_mode.{name}") == 1


def test_each_frame_step_declares_its_try_mode():
    import build_site

    modes = {name: mode for steps in build_site.DEMO_STEPS.values() for name, mode, _ in steps}
    assert set(modes) == set(STUDENT) | set(FACULTY)
    assert {name for name, mode in modes.items() if mode == "watch"} == {"rewrite", "class-standing"}
    assert {name: mode for name, mode in modes.items() if mode not in {"watch", "local"}} == {
        "interview": "interview", "feedback": "feedback",
    }


def test_guide_copy_and_navigation_cover_every_tour_step(built_tour):
    site, bundle = built_tour
    repo = Path(__file__).resolve().parents[2]
    copy = json.loads((repo / "data/copy/demo.json").read_text(encoding="utf-8"))
    guide = copy["guide"]
    assert guide["welcome"] == {
        "heading": "Welcome to the demo",
        "body": "This is a sample, not a live class. You don't need to sign in, and nothing you click "
                "is graded. We can point out what matters on each page, or you can look around yourself.",
        "start": "Show me around",
        "explore": "Explore on my own",
    }
    assert guide["label"] == "Demo"
    assert guide["reopen"] == "Show me around"
    assert guide["controls"] == {"back": "Back", "next": "Next", "close": "Close",
                                 "place": "{current} of {total}", "next_step": "Next step: {heading}",
                                 "finish": "Finish"}
    assert set(guide["steps"]) == set(PATHS)
    for persona, steps in PATHS.items():
        assert set(guide["steps"][persona]) == set(steps)
        for i, step in enumerate(steps):
            page = f"demo/{persona}/{step}/index.html"
            tags = Tags(site / page).tags
            assert [s["src"].split("/")[-1] for s in tags["script"] if "src" in s
                    and s["src"].split("/")[-1] in ("tour.js", "guide.js")] == ["tour.js", "guide.js"]
            reopen, = [b for b in tags["button"] if "data-guide-open" in b]
            assert "hidden" in reopen and "data-eb-locked" in reopen
            assert reopen["data-eb-origin"] == "data/copy/demo.json#guide.reopen"
            assert any("data-guide" in d and "hidden" in d for d in tags["div"])
            links = {a["data-tour-link"]: a["href"] for a in tags["a"] if "data-tour-link" in a}
            assert [a["href"] for a in tags["a"] if "data-guide-advance" in a] == [links["next"]]
            label, = [d for d in tags["div"] if "data-guide-label" in d]
            assert "hidden" not in label and "data-eb-locked" in label
            assert label["data-eb-origin"] == "data/copy/demo.json#guide.label"
            blocks = {b["json_path"]: b["original_text"] for b in bundle["pages"][page]
                      if b["source_ref"].startswith("data/copy/demo.json#guide.")}
            for group in ("welcome", "controls"):
                for name, value in guide[group].items():
                    if group == "controls" and name == ("next_step" if i == len(steps) - 1 else "finish"):
                        continue
                    assert blocks[f"guide.{group}.{name}"] == value
            panels = guide["steps"][persona][step]
            assert 2 <= len(panels) <= 3
            assert list(panels) == [str(n) for n in range(1, len(panels) + 1)]
            assert sum("data-guide-panel" in d for d in tags["div"]) == len(panels)
            for number, panel in panels.items():
                assert set(panel) == {"heading", "body"}
                assert 1 <= len(panel["heading"].split()) <= 5
                assert "—" not in panel["heading"] + panel["body"]
                for name, value in panel.items():
                    assert blocks[f"guide.steps.{persona}.{step}.{number}.{name}"] == value
