"""Check the Faculty screens as emitted, before browser scripts run."""

import json
import re
import shutil
import sys
from html import unescape
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools"))

from fresh_site_build import build_fresh_site
from test_demo_tour import Tags, assert_hidden_target
import build_site

SAMPLE = json.loads((ROOT / "data/demo/halvard-sample.json").read_text())


@pytest.fixture(scope="module")
def faculty_site():
    tmp, site, _ = build_fresh_site("faculty-")
    yield Path(site)
    shutil.rmtree(tmp)


def faculty_page(site, screen):
    return site / f"faculty/{screen}/index.html"


def test_planner_defaults_to_halvard_and_renders_every_subject(faculty_site):
    page = faculty_page(faculty_site, "planner")
    markup = page.read_text()
    subjects = json.loads((ROOT / "data/taxonomy/subjects.json").read_text())
    assert set(re.findall(r'<option value="([^"]+)"[^>]*>', markup.split('</select>', 1)[0])) == set(subjects)
    assert re.search(r'<option value="criminal" selected[^>]*>Criminal law and procedure</option>', markup)
    panels = Tags(page).tags["div"]
    assert next(p for p in panels if p.get("data-faculty-subject-result") == "criminal").get("hidden", False) is False
    assert any(p.get("data-faculty-subject-result") == "administrative" and "hidden" in p for p in panels)
    criminal_panel = markup.split('data-faculty-subject-result="criminal"', 1)[1].split("</div>", 1)[0]
    assert "State of Meridian v. Halvard" in criminal_panel and "m05-dwi-meridian" in criminal_panel
    assert 'href="../../../cost-per-credit.html"' in markup
    assert "No matter yet." in markup


def test_planner_lists_the_sample_matter_first_in_one_list(faculty_site):
    markup = faculty_page(faculty_site, "planner").read_text()
    panel = markup.split('data-faculty-subject-result="criminal"', 1)[1].split("data-faculty-subject-result", 1)[0]
    assert panel.count('role="list"') == 1
    items = re.findall(r'<div role="listitem"><a [^>]*href="([^"]+)"', panel)
    assert len(items) == panel.count("<a ") == 4 and "m05-dwi-meridian" in items[0]
    for href in items:
        assert (faculty_page(faculty_site, "planner").parent / href).is_file()


def test_planner_links_stay_in_the_current_frame(faculty_site):
    tags = Tags(faculty_page(faculty_site, "planner")).tags
    links = [link for link in tags["a"] if link["href"].startswith("../../matters/")
             or link["href"] == "../../../cost-per-credit.html"]
    assert len(links) > 1
    assert all(link.get("target", "_self") == "_self" for link in links)


def test_planner_matter_links_have_minimum_pressable_height():
    css = (ROOT / "app/demo/tour.css").read_text()
    rule = re.search(r"\.faculty-matters\s+a\s*\{([^}]+)\}", css)
    assert rule and "display: inline-flex" in rule[1] and "min-height: 44px" in rule[1]


def test_faculty_selects_can_shrink_to_their_card_content_width():
    css = (ROOT / "app/demo/tour.css").read_text()
    rule = re.search(r"\.faculty-page main select\s*\{([^}]+)\}", css)
    assert rule and "width: 100%" in rule[1] and "min-width: 0" in rule[1]


@pytest.mark.parametrize(("leaf", "field"), [
    ("oral.total", "points"),
    ("oral.total", "maximum"),
    ("grading.cap", "rewrite_cap"),
])
def test_production_build_rejects_a_required_template_field_removal(leaf, field, monkeypatch, capsys):
    section, name = leaf.split(".")
    copy = json.loads((ROOT / "data/copy/faculty.json").read_text())
    copy[section][name] = copy[section][name].replace("{" + field + "}", "49")
    load_json = build_site.load_json

    def edited_copy(path):
        if Path(path) == ROOT / "data/copy/faculty.json":
            return copy
        return load_json(path)

    class OutputStarted(Exception):
        pass

    def clean_output():
        raise OutputStarted

    monkeypatch.setattr(build_site, "load_json", edited_copy)
    monkeypatch.setattr(build_site, "clean_output", clean_output)
    monkeypatch.setattr(build_site, "EDMAP", build_site._EditorMap())
    try:
        result = build_site.main(["--check"])
    except OutputStarted:
        pytest.fail("The build accepted a template with a missing field")
    assert result == 1
    output = capsys.readouterr().out
    assert leaf in output and field in output


def test_oral_renderer_sums_the_section_scores(monkeypatch):
    sample = json.loads((ROOT / "data/demo/halvard-sample.json").read_text())
    sample["oral_assessment"]["point_total"] = 39
    markup = []
    monkeypatch.setattr(build_site, "write_faculty_page",
                        lambda _, __, screen, body, **kwargs: markup.append(body))
    build_site.build_faculty_oral(build_site.load_corpus(), sample)
    assert re.search(r"data-oral-complete[^>]*>40 out of 49</span>", markup[0])


def test_oral_letter_grades_skip_e(faculty_site):
    markup = faculty_page(faculty_site, "oral").read_text()
    menu = markup.split('id="oral-letter-grade"', 1)[1].split("</select>", 1)[0]
    assert re.findall(r'<option value="([^"]+)"', menu) == ["A", "B", "C", "D", "F"]


def test_planner_renders_a_longer_semester_deliverable_list(faculty_site):
    markup = faculty_page(faculty_site, "planner").read_text()
    lists = {name: items.count("<li") for name, items in re.findall(
        r'<ul data-faculty-deliverables="([^"]+)"[^>]*>(.*?)</ul>', markup, re.S)}
    assert 0 < lists["short"] < lists["semester"]
    assert 'value="semester" selected' in markup
    assert 'data-faculty-deliverables="semester">' in markup
    assert 'data-faculty-deliverables="short" hidden>' in markup


def test_class_setup_has_the_sample_and_names_the_policy_owner(faculty_site):
    markup = faculty_page(faculty_site, "class-setup").read_text()
    for text in ("Two-person law firms", "same partner all semester", "shares the work evenly",
                 "cross-examines", "practicing lawyers", "formal briefing",
                 "The lead faculty sets the plagiarism policy."):
        assert text in markup
    assert 'value="required" selected' in markup


def test_class_setup_states_the_result_of_each_attendance_choice(faculty_site):
    markup = faculty_page(faculty_site, "class-setup").read_text()
    copy = json.loads((ROOT / "data/copy/faculty.json").read_text())["class_setup"]
    assert set(copy["attendance_result"]) == set(copy["attendance"])
    region = markup.split('</select>', 1)[1].split('</section>', 1)[0]
    assert '<div aria-live="polite">' in region
    shown = re.search(r'<p data-faculty-attendance-result="required"(?! hidden)[^>]*>([^<]+)</p>', region)
    hidden = re.search(r'<p data-faculty-attendance-result="optional" hidden[^>]*>([^<]+)</p>', region)
    assert shown and unescape(shown[1]) == copy["attendance_result"]["required"]
    assert hidden and unescape(hidden[1]) == copy["attendance_result"]["optional"]


def test_stipend_line_names_teaching_assistants(faculty_site):
    markup = faculty_page(faculty_site, "planner").read_text()
    assert "Paid teaching assistants more readily meet" in markup
    assert "teaching faculty" not in markup


@pytest.mark.parametrize("screen", ["planner", "class-setup"])
def test_planning_screens_render_with_controls_locked(faculty_site, screen):
    page = faculty_page(faculty_site, screen)
    tags = Tags(page).tags
    assert tags["select"]
    assert all("disabled" in attrs for attrs in tags["select"])
    assert SAMPLE["sample_notice"] in page.read_text()
    assert ">Sample<" in page.read_text()
    assert_hidden_target(Tags(page), "demo-watch")


def test_planning_script_uses_no_storage_or_network():
    assert_memory_only("plan")


def assert_memory_only(script):
    source = (ROOT / f"app/demo/faculty-{script}.js").read_text()
    assert not re.search(
        r"\b(?:localStorage|sessionStorage|indexedDB|cookie|fetch|XMLHttpRequest|"
        r"WebSocket|EventSource|sendBeacon|caches)\b", source)


INSTRUMENT = json.loads((ROOT / "data/curriculum/assessment-instrument.json").read_text())["content"]


def test_grading_contains_draft_and_returned_memos_with_sample_scores(faculty_site):
    page = faculty_page(faculty_site, "grading")
    markup = page.read_text()
    assert 'id="faculty-first-pass"' in markup and 'id="faculty-rewrite"' in markup
    tags = Tags(page).tags
    assert_hidden_target(Tags(page), "demo-rewrite")
    # The shared script-off embed selector expects this fragment at the main level.
    assert re.search(r'<span id="demo-rewrite" hidden></span>\s*<div data-faculty-grading', markup)
    for view, excerpt in (("original", SAMPLE["first_pass"]), ("returned", SAMPLE["rewrite"])):
        for section in excerpt["memo"].values():
            assert section.split("\n\n")[0] in unescape(markup)
        for heading in excerpt["result"]["assessment"]["headings"]:
            assert heading["observations"][0]["rationale"] in unescape(markup)
            control = f'{view}-{heading["heading_id"]}-input'
            assert any(attrs.get("id") == control and "disabled" in attrs for attrs in tags["select"])
            assert re.search(rf'<select id="{control}"[^>]*>.*?<option value="{heading["score"]}" selected', markup, re.S)
    assert SAMPLE["sample_notice"] in markup and ">Sample<" in markup
    assert "within one week" in markup
    assert "rewrite is open" in markup.lower() and "rewrite closed" in markup.lower()
    assert 'aria-live="polite"' in markup


def test_returned_rewrite_is_final_and_offers_no_second_rewrite(faculty_site):
    markup = faculty_page(faculty_site, "grading").read_text()
    first, rewrite = markup.split('<div id="faculty-rewrite">', 1)
    rewrite = rewrite.split("</main>", 1)[0]
    returned = SAMPLE["rewrite"]["result"]["assessment"]["headings"]
    assert 'data-grade-rewrite="open"' in first and "data-grade-final" not in first
    assert "data-grade-rewrite=" not in rewrite
    assert "rewrite is open" not in rewrite.lower() and "one week" not in rewrite
    assert rewrite.count(">This rewrite score is final.<") == len(returned)
    for heading in returned:
        anchor = f'returned-{heading["heading_id"]}'
        assert re.search(rf'<div class="faculty-status" id="{anchor}-rewrite"><span[^>]*data-grade-final', rewrite)
        assert re.search(rf'id="{anchor}-score">.*?data-grade-competence="competent"', rewrite, re.S)
    cap = INSTRUMENT["scale"]["maximum"] - 1
    assert re.match(rf'<p data-grade-cap[^>]*>A rewrite can score at most {cap}\.</p><div class="faculty-columns">', rewrite)


def test_cap_refusal_is_a_labelled_message_beside_each_returned_score(faculty_site):
    markup = faculty_page(faculty_site, "grading").read_text()
    first, rewrite = markup.split('<div id="faculty-rewrite">', 1)
    cap = INSTRUMENT["scale"]["maximum"] - 1
    refusals = re.findall(
        r'</select><div class="faculty-refusal" data-grade-refusal hidden>'
        r'<span[^>]*class="eb-candidate faculty-refusal__label"[^>]*>([^<]+)</span> <span[^>]*>([^<]+)</span></div>', rewrite)
    assert refusals == [("Score not changed.", f"A rewrite can score at most {cap}.")] * len(
        SAMPLE["rewrite"]["result"]["assessment"]["headings"])
    assert "data-grade-refusal" not in first
    # Routine score changes reach assistive technology without a second visible line.
    regions = re.findall(r'<p([^>]*)role="status" aria-live="polite"></p>', markup)
    assert regions and all('class="faculty-announce"' in attrs for attrs in regions)
    css = (ROOT / "app/demo/tour.css").read_text()
    rule = re.search(r"\.faculty-announce\s*\{([^}]+)\}", css)
    assert rule and "clip-path: inset(50%)" in rule[1] and "position: absolute" in rule[1]


def test_grading_thresholds_are_supplied_by_the_instrument(faculty_site):
    markup = faculty_page(faculty_site, "grading").read_text()
    thresholds = INSTRUMENT["thresholds"]
    cap = INSTRUMENT["scale"]["maximum"] - 1
    assert f'data-competence-score="{thresholds["default_competence_score"]}"' in markup
    assert f'data-redo-eligible-below="{thresholds["default_redo_eligible_below"]}"' in markup
    assert f'data-rewrite-cap="{cap}"' in markup
    source = (ROOT / "app/demo/faculty-grade.js").read_text()
    assert not re.search(r"(?:[<>]=?|===?)\s*\d+\b", source)
    copy = json.loads((ROOT / "data/copy/faculty.json").read_text())["grading"]
    assert "{rewrite_cap}" in copy["cap"]


def test_grading_script_uses_no_storage_or_network():
    assert_memory_only("grade")


def test_standing_shows_one_named_result_and_sorts_scores(faculty_site):
    markup = faculty_page(faculty_site, "standing").read_text()
    rows = re.findall(r"<tr[^>]*>(.*?)</tr>", markup.split("<tbody>", 1)[1], re.S)
    student = SAMPLE["student"]["name"]
    assert len(rows) == len(SAMPLE["class_standing"]["rows"]) == 12
    named = [row for row in rows if student in row]
    assert len(named) == 1
    assert "Your result" in named[0]
    assert all("Classmate" in row for row in rows if student not in row)
    assert [int(re.search(r"<td>(\d+)</td>", row)[1]) for row in rows] == sorted(
        (row["points"] for row in SAMPLE["class_standing"]["rows"]), reverse=True)
    assert "Each student sees only this view" in markup
    assert SAMPLE["sample_notice"] in markup and ">Sample<" in markup
    assert_hidden_target(Tags(faculty_page(faculty_site, "standing")), "demo-watch")


def test_oral_form_is_complete_before_scripts_run(faculty_site):
    page = faculty_page(faculty_site, "oral")
    markup = page.read_text()
    tags = Tags(page).tags
    sample = SAMPLE["oral_assessment"]
    assert sample["exercise"] in markup
    assert unescape(markup).index("The student previewed") < markup.index("<form")
    assert {attrs["data-oral-section"] for attrs in tags["section"] if "data-oral-section" in attrs} == set(sample["sections"])
    controls = {tag["id"]: tag for tag in tags["select"]}
    assert len(controls) == len(sample["sections"]) + 1
    assert all("disabled" in control for control in controls.values())
    expected_options = [""] + [str(score) for score in range(
        INSTRUMENT["scale"]["minimum"], INSTRUMENT["scale"]["maximum"] + 1)]
    for section, score in sample["sections"].items():
        options = markup.split(f'<select id="oral-{section}"', 1)[1].split("</select>", 1)[0]
        assert re.findall(r'<option value="([^"]*)"', options) == expected_options
        assert f'value="{score}" selected' in options
        assert any(label.get("for") == f"oral-{section}" for label in tags["label"])
    assert 'value="' + sample["letter_grade"] + '" selected' in markup
    assert all(f'value="{grade}"' in markup for grade in "ABCDF")
    assert len(tags["textarea"]) == 1 and "disabled" in tags["textarea"][0]
    assert sample["critique"] in unescape(markup)
    total = sum(sample["sections"].values())
    maximum = len(sample["sections"]) * INSTRUMENT["scale"]["maximum"]
    assert total == sample["point_total"]
    assert f"{total} out of {maximum}" in markup
    assert "Incomplete" in markup and 'aria-live="polite"' in markup
    assert SAMPLE["sample_notice"] in markup and ">Sample<" in markup
    assert_hidden_target(Tags(page), "demo-watch")


def test_faculty_copy_assigns_plagiarism_policy_only_to_lead_faculty(faculty_site):
    expected = "The lead faculty sets the plagiarism policy."
    for screen in ("planner", "class-setup", "grading", "standing", "oral"):
        markup = faculty_page(faculty_site, screen).read_text()
        assert markup.count(SAMPLE["sample_notice"]) == 1
        markup = markup.split("<main", 1)[1].split("</main>", 1)[0]
        without_policy = re.sub(r">Plagiarism policy<", "><", markup).replace(expected, "")
        assert "plagiarism" not in unescape(without_policy).lower()


def test_oral_script_uses_no_storage_or_network():
    assert_memory_only("oral")


def test_faculty_pages_are_in_browser_matrix():
    matrix = json.loads((ROOT / "tools/platform_browser_matrix.json").read_text())
    assert {item["path"] for item in matrix["pages"] if item["path"].startswith("faculty/")} == {
        f"faculty/{screen}/index.html" for screen in ("planner", "class-setup", "grading", "standing", "oral")
    }
