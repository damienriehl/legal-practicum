"""Check links in the published Markdown API reference."""

from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import build_site as bs


def test_link_sweep_rejects_a_missing_relative_markdown_target(tmp_path, monkeypatch):
    out = tmp_path / "site" / "platform"
    data = out / "data"
    data.mkdir(parents=True)
    (data / "api-contracts.md").write_text(
        "[Comments](../../docs/API-CONTRACTS.md#reviewer-comments)\n"
        "[Local](./local.md#details)\n"
        "```md\n[Example](missing-example.md)\n```\n\n"
        "    [Indented example](missing-indented.md)\n"
        "    [Another indented example](missing-other.md)\n\n"
        "This paragraph continues on the next line.\n"
        "    [Live link](missing-live.md)\n",
        encoding="utf-8",
    )
    (data / "local.md").write_text("## Details\n", encoding="utf-8")
    monkeypatch.setattr(bs, "OUT", str(out))

    assert bs.check_links() == (
        2, [
            "data/api-contracts.md: broken link ../../docs/API-CONTRACTS.md",
            "data/api-contracts.md: broken link missing-live.md",
        ],
    )


def test_published_api_reference_contains_the_complete_comments_contract():
    reference = (Path(bs.OUT) / "data/api-contracts.md").read_text(encoding="utf-8")
    assert "POST /v1/reviewer-comments" in reference
    assert "GET /edit/reviewer-comments" in reference
    assert "IPv6 /64 prefix" in reference
    assert "`REVIEWER_COMMENTS_ATTEMPTS_PER_VISITOR` (40 per window)" in reference
    assert "`REVIEWER_COMMENTS_ATTEMPTS_PER_SITE` (600 per window)" in reference
    assert "`REVIEWER_COMMENTS_PER_VISITOR_DAY` (60)" in reference
    assert "../../docs/API-CONTRACTS.md" not in reference
