"""The front page uses the production build and accepted-scalar apply path."""
from pathlib import Path
import shutil
import sys

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import apply_suggestions as apply
import build_site as site
import verify_pitch
from fresh_site_build import build_fresh_site


FRONT = "front.html"
RELPATH = "data/copy/front.json"


def test_generated_front_preserves_public_bytes_and_maps_prose():
    tmp, out, bundle = build_fresh_site()
    try:
        page = Path(out).parent / "index.html"
        html = page.read_bytes()
        assert b"data-ebsrc" not in html
        assert html == (Path(site.SITE) / "index.html").read_bytes()
        blocks = bundle["pages"][FRONT]
        refs = {block["source_ref"]: block for block in blocks}
        for path in ("hero.title", "hero.lede", "hero.byline", "gains.lead",
                     "gains.leadership", "footer.byline"):
            block = refs[f"{RELPATH}#{path}"]
            assert block["kind"] == "json_scalar"
            assert block["json_path"] == path
        assert bundle["pages"]["index.html"]
        assert bundle["pages"]["adopt/index.html"]
    finally:
        shutil.rmtree(tmp)


@pytest.mark.parametrize(("path", "proposed", "rendered"), [
    ("hero.lede", 'New front-page copy with <b>literal</b> & data-ebsrc="quotes".',
     "New front-page copy with &lt;b&gt;literal&lt;/b&gt; &amp; data-ebsrc=&quot;quotes&quot;."),
    ("gains.leadership", "Leadership. Build on what your faculty already teach.",
     "<b>Leadership.</b> Build on what your faculty already teach."),
    ("demo.student_description", "Follow the student through the Halvard matter.",
     "Follow the student through the Halvard matter."),
    ("demo.faculty_description", "Walk through an example course.", "Walk through an example course."),
])
def test_accepted_front_scalar_flows_through_apply_and_rebuild(
        tmp_path, monkeypatch, path, proposed, rendered):
    data = tmp_path / "data"
    shutil.copytree(site.DATA, data)
    for name in ("app", "docs", "tools"):
        (tmp_path / name).symlink_to(Path(site.ROOT) / name, target_is_directory=True)
    monkeypatch.setattr(site, "ROOT", str(tmp_path))
    monkeypatch.setattr(site, "DATA", str(data))
    monkeypatch.setattr(site, "MATTERS_DIR", str(data / "matters"))
    monkeypatch.setattr(site, "CURRICULUM_DIR", str(data / "curriculum"))

    first, _, before = build_fresh_site()
    shutil.rmtree(first)
    ref = f"{RELPATH}#{path}"
    block = next(block for block in before["pages"][FRONT] if block["source_ref"] == ref)
    row = {**block, "id": "front-edit", "page": FRONT, "new_text": proposed}
    status, patches = apply._gate_group([row], {ref: block}, tmp_path)
    assert status == ""
    assert apply.apply_file_patches(tmp_path, RELPATH, patches) == {"front-edit": True}

    second, out, after = build_fresh_site()
    try:
        html = (Path(out).parent / "index.html").read_text(encoding="utf-8")
        assert rendered in html
        if path == "demo.student_description":
            assert rendered in (Path(out) / "demo" / "index.html").read_text()
        assert ' data-ebsrc="' not in html
        updated = next(block for block in after["pages"][FRONT] if block["source_ref"] == ref)
        assert updated["index"] == block["index"]
        assert updated["original_hash"] != block["original_hash"]
    finally:
        shutil.rmtree(second)



def test_front_demo_links_and_editable_shared_copy():
    tmp, out, bundle = build_fresh_site()
    try:
        page = Path(out).parent / "index.html"
        parser = verify_pitch._parse(page)
        demo = next(element for element in parser.elements if element.attrs.get("id") == "demo")
        assert demo.tag == "aside"
        assert any(element.tag == "header" and "hero" in element.attrs.get("class", "").split()
                   for element in verify_pitch._ancestors(demo.parent))
        nav = [element for element in parser.elements if element.tag == "a"
               and element.attrs.get("href") == "#demo"
               and any(parent.tag == "nav" for parent in verify_pitch._ancestors(element.parent))]
        assert len(nav) == 1
        assert verify_pitch._descendant_text(nav[0]).strip() == "Try the demo"
        paths = {"student": "student/start-week", "faculty": "faculty/plan-course"}
        front = {block["source_ref"]: block for block in bundle["pages"][FRONT]}
        tour = {block["source_ref"]: block for block in bundle["pages"]["demo/index.html"]}
        for persona, path in paths.items():
            destination = f"/platform/demo/{path}/index.html"
            assert destination in {element.attrs.get("href") for element in parser.elements
                                   if element.tag == "a" and any(parent is demo for parent in
                                       verify_pitch._ancestors(element.parent))}
            assert (Path(out) / "demo" / path / "index.html").is_file()
            for field in ("name", "description", "length"):
                ref = f"{RELPATH}#demo.{persona}_{field}"
                assert front[ref]["kind"] == tour[ref]["kind"] == "json_scalar"
                assert front[ref]["original_hash"] == tour[ref]["original_hash"]
        assert front[f"{RELPATH}#demo.heading"]["original_text"] == "Try the demo"
        assert f"{RELPATH}#demo.faculty_preview" not in front
        assert "placeholder" not in verify_pitch._descendant_text(demo).lower()
        assert not verify_pitch._demo_entry_errors(parser)
    finally:
        shutil.rmtree(tmp)


def test_front_demo_privacy_precedes_both_links_and_shares_editable_source():
    tmp, out, bundle = build_fresh_site()
    try:
        ref = "data/copy/demo.json#entry.privacy"
        copy = site.load_json(Path(site.DATA, "copy", "demo.json"))["entry"]["privacy"]
        parser = verify_pitch._parse(Path(out).parent / "index.html")
        card = next(element for element in parser.elements if element.attrs.get("id") == "demo")
        contents = [element for element in parser.elements
                    if card in verify_pitch._ancestors(element.parent)]
        notice = next((element for element in contents if element.tag == "p"
                       and verify_pitch._descendant_text(element).strip() == copy), None)
        assert notice is not None, "The home demo card must show the privacy notice"
        assert all(contents.index(notice) < index for index, element in enumerate(contents)
                   if element.tag == "a")
        for page in (FRONT, "demo/index.html"):
            block = next(block for block in bundle["pages"][page] if block["source_ref"] == ref)
            assert block["original_text"] == copy
    finally:
        shutil.rmtree(tmp)
