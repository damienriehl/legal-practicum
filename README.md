# Legal Practicum

Consolidating five decades of legal-education reform scholarship into a
layered whole — a canonical text, a structured practicum curriculum, and an
AI-assisted delivery platform — that trains the next generation of lawyers through a
**human-and-AI ("centaur") apprenticeship**.

**John Sonsteng and Damien Riehl, with Roger Haydock, Contributing Author; Abby Breit, Executive Editor; and Elise Carlson and Mary Skinner Nadeau, Editors.** Hosted by Damien Riehl;
open-source and **MIT-licensed**. Extends the open-access
spirit of the [Open Resource Tool](https://www.openresourcetool.info/) (Mitchell Hamline
C-LAB × IGUL / Bahçeşehir University) and the [Trialbook](https://trialbook.org/)
text and AI platform.

> **Status:** the pitch site AND a working practicum platform v0 — a complete open data
> spine (20 deep simulated matters, a FOLIO-mapped skills taxonomy, a simulated law
> firm), a generated curriculum site, and a live client-interview simulator with AI
> debrief and memo critique. Direction to be confirmed with John & Roger.

## What's here

| Path | What it is |
|------|-----------|
| `site/index.html` | The generated single-page **pitch walkthrough**. Edit its prose in `data/copy/front.json` and its layout in `tools/front-page.template.html`. |
| `site/platform/` | The **generated practicum platform**: curriculum modules, skills browser, matter library, 20 exercise packets, firm dashboard, client-interview chat. Never edit by hand — regenerate. |
| `data/` | **The data spine** (single source of truth): JSON Schemas, the skills/tasks taxonomy with live-verified FOLIO IRIs, the fictional **State of Meridian** + six real-state jurisdiction files, the frozen 20-matter manifest, 20 matter corpora (facts, case files, personas, rubrics, business layers), and the **Ellingboe & Ravndal LLP** firm dataset. |
| `app/worker/` | Cloudflare Worker: `/v1/session · /v1/chat · /v1/debrief · /v1/critique` — server-side persona injection, turn caps, spend-capped hosted pool (dormant until a key is set), **provider-agnostic BYOK** (Anthropic / Google Gemini / OpenAI). Contract: `app/worker/API-CONTRACTS.md`. |
| `app/chat/` | Source of the chat + critique UI (copied into the site at build). Mock harness: `app/chat/test.html`. |
| `tools/build_site.py` | Regenerates the front page and `site/platform/` from the spine (`--check` = fatal link/leak checks). |
| `tools/validate_spine.py` | The 31-check integrity gate (referential, money-math, persona, rubric, taxonomy, Day Zero offsets, JSON-LD identifier bases). Run per matter with `--matter mNN`. |
| `tools/build_worker_personas.py` | Builds the Worker's server-only persona bundle + leak-safe debrief fact map. |
| `docs/` | Design record: master outline, brainstorms, the build plan, research briefs (validator spec, design direction, viz spec, interview pedagogy, LLM facts), style guide, data-spine conventions. |

## The idea in one breath

The project's source scholarship forms a trilogy — *A Legal Education Renaissance*
(the diagnosis) → *The Legal Practicum Method* + the live Skills Practicum (the solution)
→ the Open Resource Tool (the commons). AI now makes the proven-but-unscalable 1:1
apprenticeship scalable: **AI gives unlimited reps + first-pass critique; human faculty
coach judgment.** Students run 20 matters through a simulated two-lawyer firm — interviewing
AI clients whose facts are tiered (volunteered → earned-by-rapport → concealed), drafting
against point-weighted rubrics, and keeping the books — the substantive law *and* the
business of law, together.

## Quickstart (open-source adopters)

**No platform fees; bring your own model API key** (Anthropic, Google Gemini, or OpenAI).

```bash
git clone https://github.com/damienriehl/legal-practicum.git sonsteng-magnum-opus && cd sonsteng-magnum-opus
cd site && python3 -m http.server 8791        # → http://localhost:8791/platform/
```

The curriculum, packets, and dashboard work immediately. For the client-interview
simulator you need an API backend — either:

1. **Use a hosted deployment** (e.g., the demo at sonsteng-dev.damienriehl.com): open any
   matter → "Interview the client" → **ADD YOUR KEY** → pick your provider, paste a
   (low-limit!) key. It is stored only in your browser and sent per-request; never stored
   server-side.
2. **Self-host the Worker** (recommended for courses): from the repository root,
   generate the Worker's local editor data first:

   <!-- adopter-worker-generators -->
   ```bash
   python3 tools/build_site.py --check
   python3 tools/build_instructor_bundle.py
   node app/worker/scripts/bundle-editor-data.mjs
   ```

   These preparation commands use only repository data and local Git history; they
   need no network access or credentials. Then `cd app/worker`, set
   `wrangler secret put SESSION_SIGNING_KEY` (random), and run
   `npx wrangler@4 deploy` (or `npx wrangler@4 deploy --dry-run`). The
   `sonsteng-api` meta tag points the site at the Worker. For hosted AI, follow
   the [guarded enablement sequence](docs/prod-enable.md#enable-hosted-ai-for-the-demo-tour).

The Worker unit tests use Node's built-in runner. The complete suite requires Node 24
because current coverage helpers use recent `node:module` APIs. The browser regression
also needs the CI-only Puppeteer installation described below.
From the repository root, generate the ignored Worker data, then run the tests:

<!-- adopter-worker-generators -->
```bash
python3 tools/build_site.py --check
python3 tools/build_instructor_bundle.py
node app/worker/scripts/bundle-editor-data.mjs
```

Then run:

```bash
cd app/worker
node --test test/*.test.js
```
(`test/redteam.mjs` is an adversarial probe, not a unit test — it needs a live
Worker URL + API key; run it separately, not via the glob.)

Regenerate the site after editing any spine data:
```bash
python3 tools/validate_spine.py && python3 tools/build_site.py --check
python3 tools/check_editorial_placeholders.py site/platform
```

The final command rejects the closed set of unresolved editorial markers used by
the publication gate. It reports only a rule identifier and artifact location;
`bash tools/preflight.sh --no-browser` runs the same check after generation.

The accessibility gate target, accepted WARN baseline, and reopening conditions are recorded in
[`docs/uat/accessibility-conformance.md`](docs/uat/accessibility-conformance.md).

### Automated checks

GitHub Actions runs three independently visible checks: **Python tests**, **Node tests**,
and an **Accessibility** matrix with default, cost-per-credit, and brochure-and-firms
sweeps. Each job uses Python 3.12, Node 24, a complete Git checkout, and regenerates its
ignored inputs with `bash tools/ci/prepare.sh`.

To reproduce the checks locally, install the pinned test dependencies and browser, then
run the same preparation step:

```bash
python3 -m pip install -r tools/ci/requirements.txt
npm install --prefix tools/ci --ignore-scripts
npx --prefix tools/ci puppeteer browsers install chrome
bash tools/ci/prepare.sh
```

Run the Python suites with `python3 -m unittest discover -s tools/tests -p 'test_*.py'`
and `python3 -m pytest tools/tests/ -q`. Run the Node suites with
`node --test tools/tests/*.test.js` and, from `app/worker/`,
`PUP_DIR="$PWD/../../tools/ci/node_modules/puppeteer" node --test test/*.test.js`.
For accessibility, set `PUP_DIR` to that package and `CHROME_BIN` to the result of its
`executablePath()` API, then use the audit commands documented in
`tools/preflight.sh`. Failed Node and accessibility jobs retain their TAP or audit log
and current JSON report for seven days; browser startup failure remains a failed check
even when no JSON report exists.

## Deployments

| Env | URL | Host | Deploy |
|-----|-----|------|--------|
| **PROD** | https://legalpracticum.org | Cloudflare Pages (project `sonsteng`) | Publisher release lane; see `docs/prod-release-operations.md` |
| **DEV** | https://sonsteng-dev.damienriehl.com | Hetzner box, nginx behind Coolify/Traefik | `bash deploy/deploy-dev.sh <branch>` |
| **API** | https://sonsteng-chat.damienriehl.workers.dev | Cloudflare Worker | `cd app/worker && npx wrangler@4 deploy` |
| **EDITOR** | https://edit.legalpracticum.org | Cloudflare Access + Worker custom domain | Ships with the default DEV Worker deploy |

- ⚠️ The DEV stack uses an explicit Compose project name (`-p sonsteng`) and **must not**
  use `--remove-orphans` — other stacks on the box share the `deploy/` dir naming.
  (Learned the hard way.)
- `deploy-dev.sh` deploys `main` by default — pass the branch explicitly when shipping
  feature work.
- **Production policy (adopted 2026-08-04):** after a change is merged and its
  release gates pass, agents may deploy it to PROD without requesting a separate
  approval. Preserve environment-specific prerequisites, deploy ordering, live
  verification, and rollback guidance. This policy covers engineering releases;
  it does not collapse the editor's distinct Approver and Publisher roles.

## Provenance & license

Original educational content in the paths enumerated by
[CONTENT-LICENSE.md](CONTENT-LICENSE.md) is available under
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/); software and associated
code remain under the [MIT License](LICENSE). The content attribution is:
**Legal Practicum — John Sonsteng and Damien Riehl, with Roger Haydock, Contributing Author; Abby Breit, Executive Editor; and Elise Carlson and Mary Skinner Nadeau, Editors**.

All 20 matters, every party, fact, and document are **original synthetic content**
(shapes mirror the live Skills Practicum; nothing derives from Trialbook/NITA materials).
Third-party assets retain their own terms in [THIRD-PARTY.md](THIRD-PARTY.md), and
taxonomy/research sources and uncleared recordings are excluded from the CC BY grant.
Skills survey provenance:
`docs/research/skills-survey.md`.
