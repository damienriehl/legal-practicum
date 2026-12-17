"""The fictional sample conforms to the spine and stays clear of instructor text."""

import html
import json
import os
from pathlib import Path
import re
import shutil
import sys

import pytest


REPO = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO / "tools"))

import build_site  # noqa: E402
import validate_spine  # noqa: E402
from fresh_site_build import build_fresh_site  # noqa: E402


DATA = REPO / "data"
SAMPLE = DATA / "demo" / "halvard-sample.json"


def read_sample():
    return json.loads(SAMPLE.read_text(encoding="utf-8"))


def sample_schema_findings(data_dir):
    world = validate_spine.discover(data_dir, None)
    schemas = validate_spine.SchemaSet(DATA / "schemas")
    assert "demo_sample" in schemas.validators, "Demo sample schema is not registered"
    report = validate_spine.Report()
    validate_spine.Validator(world, schemas, report, strict=False, online=False)._schema_pass()
    return [finding.message for finding in report.findings if finding.check == "F29"]


@pytest.fixture
def sample_spine(tmp_path):
    path = tmp_path / SAMPLE.relative_to(DATA)
    path.parent.mkdir()
    return path


def test_sample_validates_against_registered_schema(sample_spine):
    sample_spine.write_text(json.dumps(read_sample()), encoding="utf-8")
    assert sample_schema_findings(sample_spine.parents[1]) == []


def test_sample_validation_names_missing_rewrite(sample_spine):
    sample = read_sample()
    del sample["rewrite"]
    sample_spine.write_text(json.dumps(sample), encoding="utf-8")
    findings = sample_schema_findings(sample_spine.parents[1])
    assert len(findings) == 1 and "rewrite" in findings[0] and "required" in findings[0]


def test_sample_validation_rejects_a_total_that_disagrees_with_section_scores(sample_spine):
    sample = read_sample()
    sample["oral_assessment"]["sections"]["opening_statement"] -= 1
    sample_spine.write_text(json.dumps(sample), encoding="utf-8")
    findings = sample_schema_findings(sample_spine.parents[1])
    assert len(findings) == 1 and "point_total" in findings[0]


def test_production_build_rejects_an_inconsistent_oral_total(monkeypatch, capsys):
    sample = read_sample()
    sample["oral_assessment"]["point_total"] -= 1
    load_json = build_site.load_json
    monkeypatch.setattr(build_site, "load_json",
                        lambda path: sample if Path(path) == SAMPLE else load_json(path))
    monkeypatch.setattr(build_site, "EDMAP", build_site._EditorMap())

    def clean_output():
        pytest.fail("The build accepted an oral total that disagrees with the section scores")

    monkeypatch.setattr(build_site, "clean_output", clean_output)
    assert build_site.main(["--check"]) == 1
    assert "point_total" in capsys.readouterr().out


@pytest.fixture(scope="module")
def corpus():
    return build_site.load_corpus()


def halvard_matter(corpus):
    return next(matter for matter in corpus["matters"] if matter["id"] == "m05")


def private_canary(corpus, source):
    matter = halvard_matter(corpus)
    if source == "concealed":
        fact = next(
            fact for persona in matter["_personas"].values()
            for fact in persona["disclosure"].get("concealed", ())
        )
        return fact["text"]
    path = Path(matter["_dir"]) / "exercise" / source
    sentences = re.split(r"(?<=[.!?])\s+", path.read_text(encoding="utf-8"))
    return next(
        part for part in sentences
        if re.fullmatch(r"[A-Z][^\n`*_<>#|]+[.!?]", part) and len(part.split()) >= 12
    )


@pytest.mark.parametrize("source", ["answer-key.md", "instructor-notes.md", "concealed"])
def test_build_rejects_private_canary_in_sample(source, corpus, monkeypatch, capsys):
    sample = read_sample()
    canary = private_canary(corpus, source)
    sample["first_pass"]["memo"]["issues"] += " " + "\n  ".join(canary.upper().split())
    load_json = build_site.load_json

    def load_with_canary(path):
        if Path(path) == SAMPLE:
            return sample
        return load_json(path)

    def unexpected_output():
        pytest.fail("The sample leak must stop the build before output is written")

    monkeypatch.setattr(build_site, "load_json", load_with_canary)
    monkeypatch.setattr(build_site, "clean_output", unexpected_output)
    assert build_site.main(["--check"]) == 1
    output = capsys.readouterr().out
    assert source in output and "halvard-sample.json" in output
    if canary.casefold() in output.casefold():
        pytest.fail("The guard printed instructor text")


def test_demo_page_guard_detects_private_canary_in_rendered_text(corpus):
    canary = private_canary(corpus, "answer-key.md")
    words = canary.swapcase().split()
    markup = "<p>" + "  ".join(f"<em>{html.escape(word)}</em>" for word in words) + "</p>"
    page = "demo/sample/index.html"
    leaks = build_site.check_demo_sample_leaks(corpus, pages={page: markup})
    if not any(page in leak and "answer-key.md" in leak for leak in leaks):
        pytest.fail("The rendered sample guard missed the private canary")


def sample_strings(value):
    if isinstance(value, str):
        yield value
    elif isinstance(value, dict):
        for child in value.values():
            yield from sample_strings(child)
    elif isinstance(value, list):
        for child in value:
            yield from sample_strings(child)


@pytest.mark.parametrize("source", ["faculty copy", "rendered Faculty page"])
def test_external_denylist_covers_faculty_prose_without_disclosing_matches(source):
    name = "Synthetic Denylist Canary"
    copy = {"oral": {"performance_summary": name.upper()}} if source == "faculty copy" else {}
    pages = {"faculty/oral/index.html":
             "<main><p>Synthetic <em>Denylist</em> Canary</p></main>"} if not copy else {}
    with pytest.raises(pytest.fail.Exception) as failure:
        assert_demo_names_absent([name], {}, copy, pages)
    assert source in str(failure.value)
    assert name.casefold() not in str(failure.value).casefold()


def test_external_denylist_reads_only_the_faculty_main():
    assert_demo_names_absent(["Synthetic Denylist Canary"], {}, {}, {
        "faculty/oral/index.html": "<header>Synthetic Denylist Canary</header><main>Sample</main>",
    })


def test_sample_names_are_absent_from_external_denylist(capsys):
    path = os.environ.get("SONSTENG_DEMO_NAME_DENYLIST")
    if not path:
        message = "SKIP: SONSTENG_DEMO_NAME_DENYLIST is unset; sample names were not checked against the external denylist"
        with capsys.disabled():
            print(message)
        pytest.skip(message)

    names = Path(path).read_text(encoding="utf-8").splitlines()
    faculty = json.loads((DATA / "copy/faculty.json").read_text(encoding="utf-8"))
    assert_demo_names_absent(names, read_sample(), faculty, {})
    tmp, site, _ = build_fresh_site("faculty-denylist-")
    try:
        root = Path(site)
        pages = {str(page.relative_to(root)): page.read_text(encoding="utf-8")
                 for page in sorted((root / "faculty").glob("*/index.html"))}
        assert len(pages) == 5
        assert_demo_names_absent(names, {}, {}, pages)
    finally:
        shutil.rmtree(tmp)


def assert_demo_names_absent(names, sample, faculty, pages):
    def normalize(text):
        return " ".join(build_site.text_norm.normalize(text).casefold().split())

    denied = [re.compile(r"(?<!\w)" + re.escape(name) + r"(?!\w)")
              for raw in names if (name := normalize(raw))]
    targets = [
        ("sample data", sample_strings(sample)),
        ("faculty copy", sample_strings(faculty)),
    ]
    for page, markup in pages.items():
        main = re.search(r"<main\b[^>]*>(.*?)</main>", markup, re.S)
        assert main is not None, f"Missing main in {page}"
        targets.append((f"rendered Faculty page {page}", [build_site._demo_page_text(main[1])]))
    for source, values in targets:
        for value in values:
            text = normalize(value)
            if any(name.search(text) for name in denied):
                pytest.fail(f"Text in {source} matches the external denylist", pytrace=False)


def test_memo_excerpt_models_question_framing_with_packet_citations():
    sample = read_sample()
    first = sample["first_pass"]["memo"]["issues"]
    revised = sample["rewrite"]["memo"]["issues"]
    questions = revised.split("\n\n")

    assert "?" not in first and "m05.exh." not in first
    assert len(questions) == 4
    assert all("?" in question and "m05.exh." in question for question in questions)
    assert "license revocation" in revised.lower()


def test_memo_feedback_quotes_its_own_version():
    sample = read_sample()
    scores = []
    for version in ("first_pass", "rewrite"):
        excerpt = sample[version]
        sides = excerpt["memo"]["strengths_and_weaknesses_both_sides"].split("\n\n")
        assert len(sides) == 2
        assert all("m05.exh." in side for side in sides)
        headings = excerpt["result"]["assessment"]["headings"]
        scores.append([heading["score"] for heading in headings])
        for heading in headings:
            memo = excerpt["memo"][heading["heading_id"]]
            for observation in heading["observations"]:
                assert all(span in memo for span in observation["evidence_spans"])
    assert scores == [[3, 6], [6, 6]]


@pytest.mark.parametrize("page", [
    "chat/assessment.html", "hours/index.html", "record/index.html",
    "templates/index.html", "demo/sample-data.js",
    "faculty/planner/index.html", "faculty/class-setup/index.html",
    "faculty/grading/index.html", "faculty/standing/index.html", "faculty/oral/index.html",
])
def test_output_sweep_checks_sample_surfaces_for_private_canary(corpus, monkeypatch, tmp_path, page):
    monkeypatch.setattr(build_site, "OUT", str(tmp_path / "platform"))
    canary = private_canary(corpus, "answer-key.md")
    words = canary.swapcase().split()
    if page == build_site.DEMO_SAMPLE_SCRIPT:
        payload = {"practice_record": {"entries": [{"matter_title": "\n".join(words)}]}}
        markup = "window.SonstengDemoSample = " + json.dumps(payload) + ";\n"
    else:
        markup = "<p>" + " ".join(f"<em>{html.escape(word)}</em>" for word in words) + "</p>"
    build_site.write_file(page, markup)
    leaks = build_site.check_no_instructor_leaks(corpus)
    if not any(page in leak and "answer-key.md" in leak for leak in leaks):
        pytest.fail(f"The output sweep missed the private canary in {page}")


@pytest.mark.parametrize(("page", "template"), [
    *[("faculty/oral/index.html", f'<input {attr}="{{}}">')
      for attr in ("aria-label", "title", "alt", "placeholder", "value", "data-total-template")],
    *[(f"demo/faculty-{screen}.js", 'const message = "{}";')
      for screen in ("plan", "grade", "oral")],
])
def test_output_sweep_checks_attributes_and_faculty_scripts(corpus, monkeypatch, tmp_path,
                                                           page, template):
    monkeypatch.setattr(build_site, "OUT", str(tmp_path / "platform"))
    canary = private_canary(corpus, "answer-key.md").swapcase()
    markup = template.format(html.escape(canary) if page.endswith(".html") else canary)
    build_site.write_file(page, markup)
    leaks = build_site.check_no_instructor_leaks(corpus)
    check_leak_diagnostic(leaks, "answer-key.md", page, canary)


@pytest.fixture
def regression_canary(corpus, request):
    source, size = request.param
    if size is None:
        tier = source
        text = next(
            text for owner, _, actual_tier, text in build_site._private_persona_facts(corpus)
            if owner is halvard_matter(corpus) and actual_tier == tier
        )
    else:
        path = Path(halvard_matter(corpus)["_dir"]) / "exercise" / source
        sentences = re.split(r"(?<=[.!?])\s+", path.read_text(encoding="utf-8"))
        text = next(
            part for part in sentences
            if re.fullmatch(r"[A-Z][^\n`*_<>#|]+[.!?]", part)
            and len(re.findall(r"\w+", part)) == size
        )
    return source, text.upper()


PRIVATE_CASES = [
    pytest.param(("rapport_gated", None), id="rapport-gated"),
    pytest.param(("answer-key.md", 7), id="short-answer-key"),
    pytest.param(("instructor-notes.md", 6), id="short-instructor-note"),
]


@pytest.mark.parametrize("regression_canary", PRIVATE_CASES, indirect=True)
def test_sample_guard_rejects_additional_private_cases(regression_canary, corpus):
    source, text = regression_canary
    sample = read_sample()
    if source == "rapport_gated":
        sample["hours_log"]["entries"][0]["narrative"] += " " + text
    else:
        sample["first_pass"]["memo"]["issues"] += " " + text
    leaks = build_site.check_demo_sample_leaks(corpus, sample=sample)
    check_leak_diagnostic(leaks, source, build_site.DEMO_SAMPLE_REL, text)


@pytest.mark.parametrize("regression_canary", PRIVATE_CASES, indirect=True)
def test_rendered_guard_rejects_additional_private_cases(
        regression_canary, corpus, tmp_path, monkeypatch):
    source, text = regression_canary
    monkeypatch.setattr(build_site, "OUT", str(tmp_path / "platform"))
    if source == "rapport_gated":
        page = build_site.DEMO_SAMPLE_SCRIPT
        sample = read_sample()
        sample["hours_log"]["entries"][0]["narrative"] += " " + text
        markup = build_site.render_demo_sample_script(sample)
    else:
        page = "chat/assessment.html"
        markup = "<p>" + " ".join(f"<em>{html.escape(word)}</em>" for word in text.split()) + "</p>"
    build_site.write_file(page, markup)
    check_leak_diagnostic(build_site.check_no_instructor_leaks(corpus), source, page, text)


def check_leak_diagnostic(leaks, source, page, text):
    if not any(source in leak and page in leak for leak in leaks):
        pytest.fail("The leak guard missed the private canary")
    if text.casefold() in " ".join(leaks).casefold():
        pytest.fail("The guard printed private text")


def test_name_denylist_checks_nested_prose_without_printing_the_name(monkeypatch, tmp_path):
    denied = "Fictitious Canaryperson"
    names = tmp_path / "denylist"
    names.write_text("  " + denied.lower() + "\n")
    sample = read_sample()
    sample["hours_log"]["entries"][0]["narrative"] += " Met FICTITIOUS\u00a0 CANARYPERSON today."
    monkeypatch.setenv("SONSTENG_DEMO_NAME_DENYLIST", str(names))
    monkeypatch.setattr(sys.modules[__name__], "read_sample", lambda: sample)
    with pytest.raises(pytest.fail.Exception, match="matches the external denylist") as error:
        test_sample_names_are_absent_from_external_denylist(None)
    if denied.casefold() in str(error.value).casefold():
        pytest.fail("The name check printed a denylisted name")


def test_sample_schema_leaves_the_rewrite_cap_to_the_instrument(sample_spine):
    sample = read_sample()
    sample["rewrite"]["result"]["assessment"]["headings"][0]["score"] = 7
    sample_spine.write_text(json.dumps(sample), encoding="utf-8")
    assert sample_schema_findings(sample_spine.parents[1]) == []


def test_short_guard_allows_shared_labels_and_fragments(corpus, monkeypatch):
    load_text = build_site.load_text

    def with_shared_prose(path):
        if Path(path).name == "answer-key.md":
            return "## Check the language of the instrument\n\nRead the file. The court heard both parties in the afternoon."
        return load_text(path)

    monkeypatch.setattr(build_site, "load_text", with_shared_prose)
    page = ("<h1>Check the language of the instrument</h1>"
            "<p>Public worksheet instructions appear here.</p>"
            "<p>Read the file. Bring your draft to class.</p>"
            "<p>The court heard both parties.</p>")
    assert build_site.check_demo_sample_leaks(corpus, pages={"demo/example.html": page}) == []
