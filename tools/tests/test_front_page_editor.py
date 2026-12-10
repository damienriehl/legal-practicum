"""The front page uses the production build and accepted-scalar apply path."""
from pathlib import Path
import shutil
import sys

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import apply_suggestions as apply
import build_site as site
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
        assert ' data-ebsrc="' not in html
        updated = next(block for block in after["pages"][FRONT] if block["source_ref"] == ref)
        assert updated["index"] == block["index"]
        assert updated["original_hash"] != block["original_hash"]
    finally:
        shutil.rmtree(second)
