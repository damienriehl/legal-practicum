"""The fictional sample conforms to the spine and stays clear of instructor text."""

import html
import json
import os
from pathlib import Path
import re
import sys

import pytest


REPO = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO / "tools"))

import build_site  # noqa: E402
import validate_spine  # noqa: E402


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


def sample_names(value):
    if isinstance(value, dict):
        for key, child in value.items():
            if key == "name" and isinstance(child, str):
                yield child
            else:
                yield from sample_names(child)
    elif isinstance(value, list):
        for child in value:
            yield from sample_names(child)


def test_sample_names_are_absent_from_external_denylist(capsys):
    path = os.environ.get("SONSTENG_DEMO_NAME_DENYLIST")
    if not path:
        message = "SKIP: SONSTENG_DEMO_NAME_DENYLIST is unset; sample names were not checked against the external denylist"
        with capsys.disabled():
            print(message)
        pytest.skip(message)

    def normalize(name):
        return " ".join(name.casefold().split())

    denied = {normalize(name) for name in Path(path).read_text(encoding="utf-8").splitlines()}
    names = {normalize(name) for name in sample_names(read_sample())}
    assert names, "The sample must supply a fictional name"
    if denied & names:
        pytest.fail("A sample name matches the external denylist")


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
])
def test_output_sweep_checks_sample_surfaces_for_private_canary(corpus, monkeypatch, tmp_path, page):
    monkeypatch.setattr(build_site, "OUT", str(tmp_path / "platform"))
    canary = private_canary(corpus, "answer-key.md")
    words = canary.swapcase().split()
    if page.endswith(".js"):
        payload = {"practice_record": {"entries": [{"matter_title": "\n".join(words)}]}}
        markup = "window.SonstengDemoSample = " + json.dumps(payload) + ";\n"
    else:
        markup = "<p>" + " ".join(f"<em>{html.escape(word)}</em>" for word in words) + "</p>"
    build_site.write_file(page, markup)
    leaks = build_site.check_no_instructor_leaks(corpus)
    if not any(page in leak and "answer-key.md" in leak for leak in leaks):
        pytest.fail(f"The output sweep missed the private canary in {page}")
