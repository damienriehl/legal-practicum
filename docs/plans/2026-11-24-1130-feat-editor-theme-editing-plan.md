---
title: Editor Theme Editing - Plan
type: feat
date: 2026-11-24
topic: editor-theme-editing
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-brainstorm
execution: code
---

# Editor Theme Editing - Plan

## Goal Capsule

- **Objective:** An editor such as Abby can try site-wide changes to fonts, colors, and block sizes, preview them across the whole site, and propose them for review, and no path lets her style one element by itself.
- **Product authority:** Damien's answer on 2026-11-24 ("All three layers"), recorded in Cockpit record `sonsteng-magnum-opus-2026-11-24-1707-abby-formatting-layers`. Source: Abby's email of 2026-11-24 ("I'd love to play around with fonts, colors, and block sizes, but I don't want to break the site"). Damien's brainstorm answers on 2026-12-09 added the shareable preview and starter palettes.
- **Open blockers:** None. The prerequisite queue plan, `docs/plans/2026-11-24-1104-feat-editor-queue-nov-requests-plan.md`, shipped in PRs #121–#125.

## Product Contract

### Summary

Give editors three layers of control over style: a theme playground over curated site-wide values, a hint that steers one-off styling toward the matching role, and plain-English design requests that Claude Code drafts. A proposed theme gets a private preview link that Damien can forward to John. Every change stays site-wide and passes review before it publishes.

### Problem Frame

Today the editor changes words only. Abby wants to experiment with the look, and she dislikes the current brown, while John likes the palette. Damien decides per proposal whether John weighs in, so John needs a way to see a proposed look without editing anything. Abby has no design training, so a raw color picker would hit the contrast guard often. A per-paragraph formatting tool would scatter one-off styles across 3,000+ blocks and drift from the site's design. The site already defines its look in about 70 shared values (colors, font roles, type scale, timing), so style edits can work at that level.

### Key Decisions

- **All three layers, not a theme panel alone.** (session-settled: user-directed — chosen over a theme panel alone: the curated controls cannot express every request, so AI design requests cover the rest.) Governs R1, R6, R7.
- **A proposed theme gets a shareable preview link.** (session-settled: user-directed — chosen over review screenshots only and over a preview confined to the editor's browser: John can browse the look before Damien makes the per-proposal John call.) Governs R2, R10, R11.
- **Colors start from vetted palettes the editor can fine-tune.** (session-settled: user-directed — chosen over a free color picker only and over palettes without tweaks: a non-designer gets safe starting points and keeps room to play.) Governs R1, R4.

### Requirements

**Theme playground**

- R1. Editors open a theme panel that exposes a curated set of site-wide controls: a starter palette, adjustments to its brand colors, a font pairing chosen from a vetted list, base text size and scale, and card width and spacing.
- R1a. The panel offers 4–6 starter palettes that pass WCAG AA, one of them the current published palette.
- R2. Unproposed changes preview across every page of the editor site, but only in the editor's own browser.
- R3. A proposed theme enters the existing review flow, and Damien accepts or declines it as one unit. Nothing an editor does in the panel publishes on its own.
- R4. The panel refuses any color pairing that fails WCAG AA contrast, and every size stays within a set range.
- R5. The editor can reset the preview to the published theme at any time.
- R10. Proposing a theme creates a private preview link. Anyone signed in to the editor site who opens it can browse every page in the proposed theme.
- R11. The public site never shows a proposed theme, and a preview link stops showing it once Damien accepts or declines the proposal.

**Role hint**

- R6. When an editor selects an element and reaches for a style change, the editor names the element's role (for example, "Body paragraph") and offers to open that role's control in the theme panel. It never offers formatting for that element alone.

**AI design requests**

- R7. Editors can file a plain-English design request (for example, "Make all the section headings larger") through the same request flow that already handles text.
- R8. Claude Code on Damien's home box drafts each request as a site-wide style change. It attaches before-and-after screenshots from several pages, along with the accessibility audit's result.
- R9. A request that asks for a one-off change comes back either as a role-level proposal or as a clarifying question to the editor. It never comes back as a one-off style.

### Key Flows

- F1. **Abby tries a new palette:** She opens the theme panel, picks a starter palette, lightens its accent, browses three pages in preview, and proposes the theme. Damien opens the preview link from review and forwards it to John. Once John weighs in, Damien accepts the theme. **Covers R1–R3, R1a, R10.**
- F2. **Abby enlarges a few paragraphs:** She selects three paragraphs and looks for a size control. The editor tells her these are body paragraphs and opens the body-text size control. **Covers R6.**

### Acceptance Examples

- AE1. Choosing a text color that fails AA against its background shows a refusal and leaves the preview unchanged. **Covers R4.**
- AE2. Closing the browser without proposing leaves the public site and other editors' views unchanged. **Covers R2, R3.**
- AE4. After Damien declines a proposed theme, its preview link shows the published theme, and the public site never changed. **Covers R10, R11.**
- AE3. The design request "Make this one paragraph red" comes back as a question or a role-level proposal, never as a style on one paragraph. **Covers R9.**

### Scope Boundaries

- **Per-element formatting:** Excluded by design.
- **Layout changes beyond the curated controls:** Reach the site only through AI design requests (R7–R9).
- **Who else approves:** Damien accepts themes. Whether John also signs off on palette changes is Damien's relationship call, made per proposal; the preview link (R10) supports it but never requires John's sign-off.
- **Font licensing:** Only fonts the site already licenses, or adds as vetted dependencies, appear in the list.

<!-- ce-section: work-relationships -->
### How This Work Fits Together

This plan covers the theme-editing feature only. The surrounding work below reflects the current understanding from Damien's 2026-12-09 call with Abby, not a committed roadmap.

- **Editor-access fixes** (a public-site footer link to edit.legalpracticum.org, and a sign-in refusal that names the email used and says to ask Damien) can proceed independently of this plan and should ship first.
- **Abby's editor guide** (a copy of `docs/editor-guide-for-john.md`) can proceed independently. It depends on this plan for its design-requests section.
- **Editor-access audit** (confirming Abby's and John's addresses on the editor's access policy) is operations work that can proceed independently.

### Outstanding Questions

- **Resolve before planning:** None.
- **Deferred to planning:**
  - **Theme storage:** Whether a theme lives as a data file that the build turns into the stylesheet, or as edits to the stylesheet itself.
  - **Preview mechanism:** How the local preview (R2) and the shareable preview link (R10) reach every page without publishing.
  - **Starter palettes:** Which 4–6 palettes ship (R1a); the planner picks AA-passing candidates, and Damien can swap any during review.
  - **Design-request cost:** How many requests to allow per day before Damien gets a nudge.
