#!/usr/bin/env python3
r"""U3 of the word-like-editing plan — editable coverage for the missing trees.

`skills/index.html` and `firm/index.html` shipped with ZERO editable blocks:
the taxonomy (`data/taxonomy/`) and the firm profile (`data/firm/`) were never
registered in the editor map, so John opened the Skills browser and found
nothing editable. U3 registers the authored prose strings (task names, task
descriptions, the firm name and letterhead note) as `json_scalar` blocks
attached to elements that are ALREADY walker candidates — so no pre-existing
block's index can shift anywhere.

These tests pin the three load-bearing properties:

  * the two zero-block pages move off zero (R1);
  * every block in the COMMITTED map survives at the SAME page + index with the
    SAME source_ref — the fresh build is a superset, never a reshuffle (R4/R8);
  * no ID or crosswalk join key (skill/task/subtask IDs, FOLIO IRIs, firm
    ledger IDs) appears inside any new editable block's text, and each new
    block's candidate element renders EXACTLY its authored source string —
    nothing more (R2 / KTD3).

The fresh map is built in-process into a temp directory (the full site build
takes <1s), so these tests never dirty the repo's site/ or build/ trees and
never depend on the committed map being regenerated first.

Run:  python3 -m pytest tools/tests/test_editable_coverage.py -q
"""

from __future__ import annotations

import json
import hashlib
from html.parser import HTMLParser
import os
from pathlib import Path
import re
import shutil
import sys
import tempfile
import unittest
from unittest.mock import patch

HERE = os.path.dirname(os.path.abspath(__file__))
TOOLS = os.path.dirname(HERE)
REPO = os.path.dirname(TOOLS)
sys.path.insert(0, TOOLS)

import text_norm          # noqa: E402
import build_site         # noqa: E402
import front_copy         # noqa: E402
from fresh_site_build import build_fresh_site  # noqa: E402

COMMITTED_MAP = os.path.join(REPO, "build", "editor-map.generated.json")

# The trees U3 brings into the map. A block whose source file lives under one
# of these is a "new-coverage" block and carries U3's extra guarantees.
NEW_TREES = ("data/taxonomy/", "data/firm/", "data/jurisdictions/", "data/copy/")

_FRESH = {}   # module-level cache: one in-process site build for the whole file
FACULTY_PAGES = {screen: f"faculty/{screen}/index.html"
                 for screen in ("planner", "class-setup", "grading", "standing", "oral")}


def _build_fresh_map():
    """Run the full generator into a temp dir and return the map bundle.

    Calls build_site.main() with OUT/BUILD_DIR redirected, so
    the repo's site/ and build/ trees stay untouched. Cached per test run."""
    if "bundle" in _FRESH:
        return _FRESH["bundle"]

    build_editor_map = build_site.build_editor_map

    def capture_faculty_markup(*args, **kwargs):
        # Public HTML loses the temporary editor attributes when the map is written.
        root = Path(build_site.OUT)
        _FRESH["faculty_html"] = {screen: (root / path).read_text(encoding="utf-8")
                                  for screen, path in FACULTY_PAGES.items()}
        _FRESH["student_feedback_html"] = (root / "chat/assessment.html").read_text(encoding="utf-8")
        return build_editor_map(*args, **kwargs)

    with patch.object(build_site, "build_editor_map", capture_faculty_markup):
        tmp, site_out, bundle = build_fresh_site("edcov-")
    with open(os.path.join(site_out, "firm", "index.html"), encoding="utf-8") as fh:
        _FRESH["firm_html"] = fh.read()
    shutil.rmtree(tmp, ignore_errors=True)

    _FRESH["bundle"] = bundle
    _FRESH["corpus_tasks"] = json.load(
        open(os.path.join(REPO, "data", "taxonomy", "tasks.json"), encoding="utf-8"))
    return bundle


class _UnanchoredMainText(HTMLParser):
    """Collect prose outside editor targets and passive references in either rendered view."""

    def __init__(self, markup):
        super().__init__()
        self.stack = []
        self.prose = set()
        self.options = set()
        self.feed(markup)

    def handle_starttag(self, tag, attrs):
        if tag == "main" or self.stack and tag not in {"br", "hr", "img", "input", "wbr"}:
            self.stack.append((tag, bool(dict(attrs).keys() & {"data-ebsrc", "data-ebrender"})))

    def handle_endtag(self, tag):
        if self.stack and self.stack[-1][0] == tag:
            self.stack.pop()

    def handle_data(self, data):
        if not self.stack or any(anchored for _, anchored in self.stack):
            return
        tag = self.stack[-1][0]
        if re.search(r"\w", data):
            if tag == "option":
                self.options.add(text_norm.norm_hash(data))
            elif tag != "script":
                self.prose.add(text_norm.normalize(data))


def _faculty_dataset_prose(sample):
    instrument = build_site.load_assessment_instrument()
    headings = {dimension["id"]: dimension["heading"] for dimension in instrument["dimensions"]}
    grading = set()
    for version in ("first_pass", "rewrite"):
        excerpt = sample[version]
        for heading, memo in excerpt["memo"].items():
            grading.add(headings[heading])
            grading.update(memo.split("\n\n"))
        for card in excerpt["result"]["assessment"]["headings"]:
            grading.add(headings[card["heading_id"]])
            for observation in card["observations"]:
                grading.add(" · ".join(observation["evidence_spans"]))
                grading.add(observation["rationale"])
    corpus = build_site.load_corpus()
    shape_labels = corpus["copy"]["matters"]["shape_labels"]
    subjects = json.loads(Path(REPO, "data/taxonomy/subjects.json").read_text())
    shapes = {shape for subject_shapes in subjects.values() for shape in subject_shapes}
    return {
        "planner": {f"{shape_labels[m['shape']]} · {m['jurisdiction'].upper() if m['tier'] == 'real' else 'Meridian'}"
                    for m in corpus["matters"] if m["id"] != sample["matter_id"] and m["shape"] in shapes},
        "class-setup": set(),
        "grading": grading,
        "standing": {str(row["points"]) for row in sample["class_standing"]["rows"]}
                    | {sample["student"]["name"] + " ("},
        "oral": {sample["oral_assessment"][field] for field in ("exercise", "critique")},
    }


def _new_coverage_blocks(bundle):
    """Every (page, block) whose source file lives under a U3 tree."""
    out = []
    for page, blocks in bundle["pages"].items():
        for b in blocks:
            relpath = b["source_ref"].split("#", 1)[0]
            if relpath.startswith(NEW_TREES):
                out.append((page, b))
    return out


def _join_keys():
    """Every identifier that is a join key another surface resolves against:
    skill/task/subtask IDs, FOLIO IRIs, firm record IDs. None may appear
    inside an editable block's text (R2)."""
    keys = set()
    tax = os.path.join(REPO, "data", "taxonomy")
    skills = json.load(open(os.path.join(tax, "skills.json"), encoding="utf-8"))
    tasks = json.load(open(os.path.join(tax, "tasks.json"), encoding="utf-8"))
    cross = json.load(open(os.path.join(tax, "folio-crosswalk.json"), encoding="utf-8"))

    def harvest(obj):
        if isinstance(obj, dict):
            for k, v in obj.items():
                if k in ("id", "skill_id", "task_id", "iri") and isinstance(v, str):
                    keys.add(v)
                else:
                    harvest(v)
        elif isinstance(obj, list):
            for item in obj:
                harvest(item)

    harvest(skills)
    harvest(tasks)
    harvest(cross)
    firm = json.load(open(os.path.join(REPO, "data", "firm", "firm.json"),
                          encoding="utf-8"))
    harvest(firm)
    # Filenames double as ids in some records; keep only real identifier shapes.
    return {k for k in keys if len(k) >= 5}


class NewCoverageTest(unittest.TestCase):
    """The missing trees are in the map, safely."""

    @classmethod
    def setUpClass(cls):
        cls.bundle = _build_fresh_map()
        cls.pages = cls.bundle["pages"]

    # ---- R1: the landing pages carry their authored copy ----------------- #
    def test_authored_page_copy_counts(self):
        # Add cover title/subtitle/byline, both skills subheads, and Elise Carlson's name/role. Drop after_skills.p4.
        self.assertEqual(len(self.pages["index.html"]), 64)
        self.assertEqual(len(self.pages["adopt/index.html"]), 30)
        self.assertEqual(len(self.pages["getting-started/index.html"]), 13)
        self.assertEqual(len(self.pages["matters/index.html"]), 13)
        self.assertEqual(len(self.pages["firm/index.html"]), 33)
        self.assertEqual(len(self.pages["demo/index.html"]), 8)
        # Both tour steps include 13 editable walkthrough leaves.
        self.assertEqual(len(self.pages["demo/student/interview/index.html"]), 56)
        self.assertEqual(len(self.pages["demo/faculty/oral-exercise/index.html"]), 50)

    def test_faculty_copy_has_one_block_per_leaf_and_page(self):
        copy = Path(REPO, "data/copy/faculty.json")
        self.assertTrue(copy.is_file())
        authored = json.loads(copy.read_text(encoding="utf-8"))

        def paths(nested, prefix):
            for name, value in nested.items():
                path = f"{prefix}.{name}"
                if isinstance(value, dict):
                    yield from paths(value, path)
                else:
                    yield path

        for screen, page in FACULTY_PAGES.items():
            section = screen.replace("-", "_")
            with self.subTest(screen=screen):
                refs = [b["source_ref"] for b in self.pages[page]
                        if b["source_ref"].startswith("data/copy/faculty.json#")]
                expected = ["data/copy/faculty.json#" + path
                            for path in paths(authored[section], section)]
                if screen in ("grading", "oral"):
                    expected.extend("data/copy/faculty.json#" + path
                                    for path in paths(authored["scores"], "scores"))
                self.assertCountEqual(refs, expected)
                notice = [b for b in self.pages[page]
                          if b["source_ref"] == "data/demo/halvard-sample.json#sample_notice"]
                self.assertEqual(len(notice), 1)

    def test_faculty_main_leaves_only_dataset_text_outside_the_editor_map(self):
        sample = json.loads(Path(REPO, "data/demo/halvard-sample.json").read_text())
        expected = _faculty_dataset_prose(sample)
        student_feedback = _FRESH["student_feedback_html"]
        self.assertNotIn("data-ebsrc", student_feedback)
        self.assertNotIn("data-ebrender", student_feedback)
        student_prose = _UnanchoredMainText(student_feedback).prose
        self.assertIn(text_norm.normalize(sample["first_pass"]["memo"]["issues"]), student_prose)
        for screen, page in FACULTY_PAGES.items():
            with self.subTest(screen=screen):
                main = _UnanchoredMainText(_FRESH["faculty_html"][screen])
                mirrored = {block["original_hash"] for block in self.pages[page]
                            if block["source_ref"].startswith("data/copy/faculty.json#")}
                self.assertLessEqual(main.options, mirrored)
                self.assertSetEqual(main.prose, {text_norm.normalize(text) for text in expected[screen]})

    def test_restored_home_leaves_are_shared_candidates(self):
        restored_refs = {
            "data/copy/home.json#explore.cards.skills.title",
            "data/copy/home.json#explore.cards.templates.title",
        }
        for code in ("M1", "M2", "M3"):
            for field in ("title", "thesis"):
                restored_refs.add(
                    "data/copy/home.json#volumes.modules.%s.%s" % (code, field))
        home = {b["source_ref"]: b for b in self.pages["index.html"]}
        for ref in sorted(restored_refs):
            with self.subTest(ref=ref):
                self.assertIn(ref, home)
                occurrences = self.bundle["occurrences"][ref]
                self.assertGreaterEqual(len(occurrences), 2)

    def test_restored_shape_labels_cover_library_and_packet_headers(self):
        shape_refs = {
            "data/copy/matters.json#shape_labels.%s" % shape
            for shape in json.load(open(os.path.join(REPO, "data", "copy", "matters.json"),
                                        encoding="utf-8"))["shape_labels"]
        }
        self.assertEqual(len(shape_refs), 10)
        library_refs = {b["source_ref"] for b in self.pages["matters/index.html"]}
        self.assertTrue(shape_refs.issubset(library_refs))
        for ref in sorted(shape_refs):
            with self.subTest(ref=ref):
                occurrences = self.bundle["occurrences"][ref]
                self.assertEqual(len(occurrences), 3)
                self.assertEqual({item["page"] for item in occurrences} & {"matters/index.html"},
                                 {"matters/index.html"})

    def test_restored_refs_are_not_transition_allowlisted(self):
        # The withdrawn refs were never members of U3's generated transition
        # families. Restoring them must keep them absent; there is no numeric
        # allowlist shrink to claim.
        allowlist = self.bundle["editor_contract_transition_allowlist"]
        restored = {
            "data/copy/home.json#explore.cards.skills.title",
            "data/copy/home.json#explore.cards.templates.title",
        }
        for code in ("M1", "M2", "M3"):
            for field in ("title", "thesis"):
                restored.add("data/copy/home.json#volumes.modules.%s.%s" % (code, field))
        restored.update(
            "data/copy/matters.json#shape_labels.%s" % shape
            for shape in json.load(open(os.path.join(REPO, "data", "copy", "matters.json"),
                                        encoding="utf-8"))["shape_labels"])
        self.assertTrue(restored.isdisjoint(allowlist))

    def test_u8_adds_at_least_24_candidates_without_orphan_refs(self):
        self.assertGreaterEqual(self.bundle["counts"]["_total"], 5917 + 24)
        page_refs = {b["source_ref"] for blocks in self.pages.values() for b in blocks}
        self.assertTrue(set(self.bundle["occurrences"]).issubset(page_refs))

    def test_page_copy_sources_are_page_local(self):
        expected = {
            "index.html": "data/copy/home.json#",
            "matters/index.html": "data/copy/matters.json#",
            "firm/index.html": "data/copy/firm.json#",
            "getting-started/index.html": "data/copy/getting-started.json#",
            "adopt/index.html": "data/copy/adopt.json#",
        }
        for page, prefix in expected.items():
            refs = [b["source_ref"] for b in self.pages[page]
                    if b["source_ref"].startswith("data/copy/")]
            with self.subTest(page=page):
                self.assertTrue(refs)
                self.assertTrue(all(ref.startswith(prefix) for ref in refs))

    def test_skills_page_moves_off_zero(self):
        blocks = self.pages["skills/index.html"]
        inventory = json.load(open(
            os.path.join(REPO, "data", "taxonomy", "editable-fields.json"),
            encoding="utf-8"))
        # U2's reviewed allowlist is the exact taxonomy coverage contract.
        self.assertEqual(len(blocks), len(inventory["editable"]))
        self.assertGreater(len(blocks), 0)

    def test_firm_page_moves_off_zero(self):
        blocks = self.pages["firm/index.html"]
        refs = {b["source_ref"] for b in blocks}
        self.assertTrue({
            "data/firm/firm.json#identity.name",
            "data/firm/firm.json#identity.letterhead_note",
        }.issubset(refs))
        self.assertEqual(len(blocks), 33)

    def test_firm_provenance_fragments_declare_the_mixed_sentence(self):
        blocks = {b["source_ref"]: b for b in self.pages["firm/index.html"]}
        for ref in (
            "data/copy/firm.json#hero.provenance_before_path",
            "data/copy/firm.json#hero.provenance_after_path",
        ):
            with self.subTest(ref=ref):
                self.assertIs(blocks[ref].get("mixed"), True)

    def test_firm_provenance_is_one_wrapper_with_independent_authored_fragments(self):
        from html.parser import HTMLParser

        class ProvenanceParser(HTMLParser):
            def __init__(self):
                super().__init__()
                self.wrapper_depth = 0
                self.wrappers = 0
                self.authored = []
                self.locked = 0

            def handle_starttag(self, tag, attrs):
                attrs = dict(attrs)
                if tag == "div" and "lede" in attrs.get("class", "").split():
                    self.wrapper_depth += 1
                    self.wrappers += 1
                if self.wrapper_depth:
                    if "data-ebsrc" in attrs:
                        self.authored.append(attrs["data-ebsrc"])
                    if "data-eb-locked" in attrs:
                        self.locked += 1

            def handle_endtag(self, tag):
                if tag == "div" and self.wrapper_depth:
                    self.wrapper_depth -= 1

        parser = ProvenanceParser()
        parser.feed(_FRESH["firm_html"])
        self.assertEqual(parser.wrappers, 1)
        self.assertEqual(parser.locked, 1)

    # ---- new blocks are well-formed json_scalars ------------------------- #
    def test_new_blocks_are_json_scalars_with_matching_paths(self):
        new = _new_coverage_blocks(self.bundle)
        self.assertTrue(new, "U3 must register blocks from the new trees")
        for page, b in new:
            with self.subTest(page=page, ref=b["source_ref"]):
                self.assertEqual(b["kind"], "json_scalar")
                relpath, locator = b["source_ref"].split("#", 1)
                # json_scalar grammar: locator IS the json_path
                self.assertEqual(b["json_path"], locator)
                # the path resolves in the real source file to the rendered
                # scalar text (JSON numbers render as text in the candidate)
                obj = json.load(open(os.path.join(REPO, relpath), encoding="utf-8"))
                cur = obj
                for key in locator.split("."):
                    cur = cur[int(key)] if isinstance(cur, list) else cur[key]
                self.assertEqual(str(cur), b["original_text"])

    # ---- R2: no ID / crosswalk key inside an editable block's text ------- #
    def test_no_join_key_inside_any_new_block_text(self):
        keys = _join_keys()
        self.assertTrue(keys)
        for page, b in _new_coverage_blocks(self.bundle):
            with self.subTest(page=page, ref=b["source_ref"]):
                for key in keys:
                    self.assertNotIn(key, b["original_text"])

    # ---- KTD3: the candidate renders EXACTLY the authored string --------- #
    def test_new_block_elements_contain_only_their_source_string(self):
        """original_hash is computed from the candidate's RENDERED text; if it
        equals the hash of the SOURCE string, the element carries the authored
        prose and nothing else (no chips, no IDs, no generated framing)."""
        instrument = build_site.load_assessment_instrument()
        sample = build_site.load_json(Path(REPO, "data/demo/halvard-sample.json"))
        scale = instrument["scale"]
        oral = sample["oral_assessment"]
        rewrite_rules = {
            "redo_eligible_below": instrument["thresholds"]["default_redo_eligible_below"],
            "rewrite_cap": build_site.assessment_rewrite_cap(instrument),
        }
        faculty_fields = {
            "grading.cap": {"rewrite_cap": rewrite_rules["rewrite_cap"]},
            "standing.points": {"maximum": sample["class_standing"]["points_possible"]},
            "oral.total": {"points": oral["point_total"], "maximum": len(oral["sections"]) * scale["maximum"]},
            "oral.scale.top": {"maximum": scale["maximum"]},
            "oral.scale.middle": {"middle": (scale["minimum"] + scale["maximum"]) // 2},
            "oral.scale.bottom": {"minimum": scale["minimum"]},
        }
        demo = build_site.load_json(Path(REPO, "data/copy/demo.json"))
        next_headings = {
            f"demo/{persona}/{step}/index.html": demo[persona]["steps"][next_step]["heading"]
            for persona, steps in build_site.DEMO_STEPS.items()
            for (step, _, _), (next_step, _, _) in zip(steps, steps[1:])
        }
        for page, b in _new_coverage_blocks(self.bundle):
            with self.subTest(page=page, ref=b["source_ref"]):
                original = b["original_text"]
                source, path = b["source_ref"].split("#", 1)
                if source == front_copy.REL_PATH:
                    original = front_copy.plain_text(original)
                fields = {}
                if b["source_ref"] == "data/copy/demo.json#faculty.steps.rewrite-cycle.story":
                    fields = rewrite_rules
                elif b["source_ref"] == "data/copy/demo.json#guide.controls.next_step":
                    fields = {"heading": next_headings[page]}
                elif source == "data/copy/faculty.json":
                    fields = faculty_fields.get(path, {})
                if fields:
                    self.assertTrue(b["mixed"])
                    for name in fields:
                        self.assertEqual(original.count("{" + name + "}"), 1)
                    original = original.format(**fields)
                self.assertEqual(b["original_hash"], text_norm.norm_hash(original))


class StabilityTest(unittest.TestCase):
    """R4/R8: nothing that was editable moved. The committed map is the
    baseline; the fresh build must contain every one of its blocks at the
    same page, the same index, the same source_ref, the same kind."""

    @classmethod
    def setUpClass(cls):
        if not os.path.exists(COMMITTED_MAP):
            raise unittest.SkipTest("no committed build/editor-map.generated.json")
        with open(COMMITTED_MAP, encoding="utf-8") as fh:
            cls.baseline = json.load(fh)
        cls.fresh = _build_fresh_map()

    def test_every_baseline_block_survives_unmoved(self):
        for page, blocks in self.baseline["pages"].items():
            fresh_blocks = self.fresh["pages"].get(page)
            self.assertIsNotNone(fresh_blocks, f"page {page} vanished from the map")
            fresh_by_index = {b["index"]: b for b in fresh_blocks}
            shape_indices = [
                b["index"] for b in fresh_blocks
                if b["source_ref"].startswith("data/copy/matters.json#shape_labels.")
            ]
            baseline_has_shape = any(
                b["source_ref"].startswith("data/copy/matters.json#shape_labels.")
                for b in blocks
            )
            for b in blocks:
                with self.subTest(page=page, ref=b["source_ref"]):
                    # U2 deliberately migrates this page's walker indices behind
                    # the live empty-queue fence. Durable source_refs, not old
                    # positional indices, are the preservation contract here.
                    if page == "skills/index.html":
                        by_ref = {item["source_ref"]: item for item in fresh_blocks}
                        self.assertIn(b["source_ref"], by_ref)
                        self.assertEqual(by_ref[b["source_ref"]]["kind"], b["kind"])
                        continue
                    expected_index = b["index"]
                    if (shape_indices and not baseline_has_shape
                            and expected_index >= shape_indices[0]):
                        expected_index += 1
                    fb = fresh_by_index.get(expected_index)
                    self.assertIsNotNone(
                        fb, f"{page}[{b['index']}] ({b['source_ref']}) is gone")
                    self.assertEqual(fb["source_ref"], b["source_ref"])
                    self.assertEqual(fb["kind"], b["kind"])

    def test_no_baseline_page_loses_blocks(self):
        for page, blocks in self.baseline["pages"].items():
            with self.subTest(page=page):
                self.assertGreaterEqual(
                    len(self.fresh["pages"].get(page, [])), len(blocks))


class OccurrencesTest(unittest.TestCase):
    """U1: every rendered location is indexed without changing page blocks."""

    @classmethod
    def setUpClass(cls):
        cls.bundle = _build_fresh_map()
        cls.occurrences = cls.bundle["occurrences"]

    def test_single_page_leaf_has_one_occurrence(self):
        ref = "data/firm/firm.json#identity.name"
        self.assertEqual(
            self.occurrences[ref],
            [{"page": "firm/index.html", "index": 1}],
        )

    def test_meridian_canon_leaf_has_ten_distinct_page_occurrences(self):
        ref = "data/jurisdictions/meridian.json#name"
        occurrences = self.occurrences[ref]
        self.assertEqual(len(occurrences), 10)
        self.assertEqual(len({item["page"] for item in occurrences}), 10)

    def test_matter_caption_has_two_occurrences(self):
        ref = "data/matters/m01-arbitration-meridian/matter.json#caption"
        self.assertEqual(len(self.occurrences[ref]), 2)

    def test_source_metadata_stays_single_valued_across_occurrences(self):
        ref = "data/jurisdictions/meridian.json#name"
        blocks = [
            block
            for page_blocks in self.bundle["pages"].values()
            for block in page_blocks
            if block["source_ref"] == ref
        ]
        self.assertEqual(len(blocks), 10)
        self.assertEqual(len({block["original_text"] for block in blocks}), 1)
        self.assertEqual(len({block["json_path"] for block in blocks}), 1)
        self.assertEqual(
            set(self.occurrences[ref][0]), {"page", "index"},
            "occurrences must not duplicate source metadata",
        )

    def test_total_block_count_includes_restored_candidates(self):
        self.assertGreaterEqual(self.bundle["counts"]["_total"], 5917 + 24)

    def test_occurrences_are_the_exact_page_block_projection(self):
        expected = {}
        for page, blocks in self.bundle["pages"].items():
            for block in blocks:
                expected.setdefault(block["source_ref"], []).append({
                    "page": page,
                    "index": block["index"],
                })
        self.assertEqual(self.bundle["schema_version"], "1.1.0")
        for ref, items in expected.items():
            self.assertTrue(all(item in self.occurrences[ref] for item in items))
        self.assertTrue(all(
            set(item) == {"page", "index"}
            for items in self.occurrences.values() for item in items
        ))


class EditorContractGuardTest(unittest.TestCase):
    """U3: both absence guards have seeded proof that they can fail."""

    PURE_REF = "data/test.json#title"

    @staticmethod
    def _block(ref=PURE_REF, source="Authored", rendered="Authored", **extra):
        block = {
            "index": 0,
            "kind": "json_scalar",
            "source_ref": ref,
            "original_text": source,
            "original_hash": text_norm.norm_hash(rendered),
            "json_path": ref.split("#", 1)[1],
        }
        block.update(extra)
        return block

    def test_mixed_element_violation_fails(self):
        pages = {"one.html": [self._block(rendered="Authored computed-value")]}
        with self.assertRaisesRegex(build_site.EditorContractError, "mixed element"):
            build_site.validate_editor_contract(pages, {}, {})

    def test_declared_mixed_element_passes(self):
        pages = {"one.html": [self._block(
            rendered="Authored computed-value", mixed=True)]}
        build_site.validate_editor_contract(pages, {}, {})

    def test_normalization_artifacts_do_not_trip_mixed_guard(self):
        pages = {"one.html": [self._block(
            source="Authored text", rendered="  Authored\u200b   text  ")]}
        build_site.validate_editor_contract(pages, {}, {})

    def test_three_render_surfaces_with_one_recorded_fails(self):
        pages = {"one.html": [self._block()]}
        rendered = {self.PURE_REF: [
            {"page": "one.html", "index": 0},
            {"page": "two.html", "index": 4},
            {"page": "three.html", "index": 2},
        ]}
        recorded = {self.PURE_REF: [
            {"page": "one.html", "index": 0},
        ]}
        with self.assertRaisesRegex(build_site.EditorContractError,
                                    "renders on 3 surfaces.*records 1"):
            build_site.validate_editor_contract(
                pages, rendered, {}, recorded_occurrences=recorded)

    def test_declared_passive_occurrences_satisfy_the_guard(self):
        pages = {"one.html": [self._block()]}
        declared = {self.PURE_REF: [
            {"page": "one.html", "index": 0},
            {"page": "two.html", "index": None},
            {"page": "three.html", "index": None},
        ]}
        build_site.validate_editor_contract(
            pages, declared, {}, recorded_occurrences=declared)

    def test_phantom_declared_occurrence_fails(self):
        pages = {"one.html": [self._block()]}
        declared = {self.PURE_REF: [
            {"page": "one.html", "index": 0},
            {"page": "two.html", "index": None},
        ]}
        rendered = {self.PURE_REF: [{"page": "one.html", "index": 0}]}
        with self.assertRaisesRegex(build_site.EditorContractError,
                                    "renders on 1 surfaces.*records 2"):
            build_site.validate_editor_contract(
                pages, rendered, {}, recorded_occurrences=declared)

    def _build_passive_seam(self, declared_page, emitted_page="one.html"):
        """Exercise declaration-vs-DOM comparison through build_editor_map."""
        ref = self.PURE_REF
        with tempfile.TemporaryDirectory(prefix="passive-guard-") as tmp:
            old = (build_site.OUT, build_site.BUILD_DIR,
                   build_site.EDITOR_MAP_PATH, build_site.PASSIVE_OCCURRENCES,
                   build_site.EDITOR_TRANSITION_ALLOWLIST_SHA256)
            try:
                build_site.OUT = os.path.join(tmp, "site")
                build_site.BUILD_DIR = os.path.join(tmp, "build")
                build_site.EDITOR_MAP_PATH = os.path.join(
                    build_site.BUILD_DIR, "editor-map.generated.json")
                build_site.PASSIVE_OCCURRENCES = {
                    ref: [{"page": declared_page, "index": None}],
                }
                build_site.EDITOR_TRANSITION_ALLOWLIST_SHA256 = {
                    hashlib.sha256(b"").hexdigest()}
                path = os.path.join(build_site.OUT, emitted_page)
                os.makedirs(os.path.dirname(path), exist_ok=True)
                with open(path, "w", encoding="utf-8") as fh:
                    fh.write('<main><p data-ebrender="%s">Authored</p></main>' % ref)
                build_site.build_editor_map("test-build")
                with open(build_site.EDITOR_MAP_PATH, encoding="utf-8") as fh:
                    return json.load(fh)
            finally:
                (build_site.OUT, build_site.BUILD_DIR,
                 build_site.EDITOR_MAP_PATH, build_site.PASSIVE_OCCURRENCES,
                 build_site.EDITOR_TRANSITION_ALLOWLIST_SHA256) = old

    def test_mismatched_passive_declaration_fails_at_build_seam(self):
        with self.assertRaisesRegex(build_site.EditorContractError,
                                    "renders on 1 surfaces.*records 1"):
            self._build_passive_seam("wrong.html")

    def test_matching_passive_declaration_passes_at_build_seam(self):
        bundle = self._build_passive_seam("one.html")
        self.assertEqual(bundle["occurrences"][self.PURE_REF], [
            {"page": "one.html", "index": None},
        ])


    def test_allowlisted_violation_passes(self):
        pages = {"one.html": [self._block(rendered="Authored computed")]}
        rendered = {self.PURE_REF: [
            {"page": "one.html", "index": 0},
            {"page": "two.html", "index": 1},
        ]}
        allowlist = {self.PURE_REF: "temporary test migration"}
        build_site.validate_editor_contract(pages, rendered, allowlist)

    def test_removing_live_coupled_ref_from_allowlist_fails(self):
        pages = {
            "one.html": [self._block()],
            "two.html": [self._block()],
        }
        rendered = {self.PURE_REF: [
            {"page": "one.html", "index": 0},
            {"page": "two.html", "index": 0},
        ]}
        with self.assertRaisesRegex(build_site.EditorContractError,
                                    "coupled ref is missing from transition allowlist"):
            build_site.validate_editor_contract(pages, rendered, {})

    def test_unannotated_task_name_pattern_is_caught(self):
        ref = "data/taxonomy/tasks.json#tasks.0.name"
        pages = {"skills/index.html": [self._block(ref=ref)]}
        rendered = {ref: [
            {"page": "skills/index.html", "index": 8},
            {"page": "modules/m1.html", "index": None,
             "pattern": "task-name"},
        ]}
        with self.assertRaisesRegex(build_site.EditorContractError,
                                    "renders on 2 surfaces.*records 1"):
            build_site.validate_editor_contract(pages, rendered, {})

    def test_new_prefix_matching_ref_cannot_expand_transition_inventory(self):
        ref = "data/taxonomy/tasks.json#tasks.999.name"
        rendered = {ref: [
            {"page": "skills/index.html", "index": 1},
            {"page": "modules/m1.html", "index": None},
        ]}
        with self.assertRaisesRegex(build_site.EditorContractError,
                                    "allowlist inventory changed"):
            build_site._editor_transition_allowlist({}, rendered)


class PageOverrideRenderTest(unittest.TestCase):
    def setUp(self):
        build_site.EDMAP.reset()
        build_site.EDMAP.enabled = True
        build_site.PAGE_OVERRIDES.clear()

    def tearDown(self):
        build_site.PAGE_OVERRIDES.clear()

    def test_renderer_prefers_surface_leaf_and_readdresses_the_block(self):
        shared = "data/copy/home.json#volumes.modules.M1.title"
        override = "data/copy/home.json#overrides.aaaaaaaaaaaaaaaa.value"
        build_site.PAGE_OVERRIDES[("modules/m1.html", shared)] = {
            "value": "Local title", "source_ref": override,
            "json_path": "overrides.aaaaaaaaaaaaaaaa.value",
        }
        html = '<main><h1 data-ebsrc="%s">Shared title</h1></main>' % shared
        rendered = build_site._apply_page_overrides("modules/m1.html", html)
        self.assertIn('data-ebsrc="%s"' % override, rendered)
        self.assertIn(">Local title</h1>", rendered)
        self.assertNotIn("Shared title", rendered)

        # A later shared edit still cannot reach the surface-owned copy.
        rerendered = build_site._apply_page_overrides(
            "modules/m1.html",
            '<main><h1 data-ebsrc="%s">Changed shared title</h1></main>' % shared)
        self.assertIn(">Local title</h1>", rerendered)

    def test_renderer_overrides_an_editable_link_and_its_read_only_repeat(self):
        shared = "data/copy/demo.json#controls.next"
        override = "data/copy/demo.json#overrides.aaaaaaaaaaaaaaaa.value"
        page = "demo/student/rewrite/index.html"
        build_site.PAGE_OVERRIDES[(page, shared)] = {
            "value": "See the hours", "source_ref": override,
            "json_path": "overrides.aaaaaaaaaaaaaaaa.value",
        }
        saved = build_site.PASSIVE_OCCURRENCES
        build_site.PASSIVE_OCCURRENCES = {shared: [
            {"page": page, "index": None}, {"page": "demo/other.html", "index": None}]}
        try:
            html = ('<main><p data-ebsrc="x#lede">Read <a href="#">this</a> first.</p>'
                    '<a class="eb-candidate" href="n" data-ebsrc="%s">Next</a>'
                    '<a href="n" data-ebrender="%s">Next</a></main>' % (shared, shared))
            rendered = build_site._apply_page_overrides(page, html)
            self.assertEqual(rendered.count(">See the hours</a>"), 2)
            self.assertIn('data-ebsrc="%s"' % override, rendered)
            self.assertIn('data-ebrender="%s"' % override, rendered)
            self.assertNotIn(shared, rendered)
            self.assertIn('Read <a href="#">this</a> first.</p>', rendered)
            self.assertEqual(build_site.PASSIVE_OCCURRENCES, {
                shared: [{"page": "demo/other.html", "index": None}],
                override: [{"page": page, "index": None}]})
            # A read-only render alone is never re-addressed.
            alone = '<main><a href="n" data-ebrender="%s">Next</a></main>' % shared
            self.assertEqual(build_site._apply_page_overrides(page, alone), alone)
        finally:
            build_site.PASSIVE_OCCURRENCES = saved

    def test_renderer_falls_back_byte_for_byte_after_revert(self):
        shared = "data/copy/home.json#volumes.modules.M1.title"
        html = '<main><h1 data-ebsrc="%s">Shared title</h1></main>' % shared
        self.assertEqual(build_site._apply_page_overrides("modules/m1.html", html), html)


if __name__ == "__main__":
    unittest.main()
