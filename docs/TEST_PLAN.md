# SIT & UAT Test Plan — QR Check-in Web App

*Companion to `docs/PRD.md`. Grounded directly in the current implementation (Setup/Upload, Scanner, Dashboard, `/api/import`, `/api/checkin`, `/api/stats`) as of the pre-event build for ASTRA KM FEST, 7 Oktober 2026.*

## 1. Objective

Verify the app is ready to replace the Power Apps check-in flow for the event, per the PRD's Success Metrics. Two test levels:

- **SIT (System Integration Test)** — does each moving part (import → DB, scan → DB, DB → dashboard, camera → API) work correctly and safely together, including edge cases a normal walkthrough won't hit (race conditions, bad network, denied camera).
- **UAT (User Acceptance Test)** — does it actually work for the two real roles (Panitia Check-in, Event Leader) doing their real job, end to end, in Bahasa Indonesia, on a phone.

**Out of scope for both** (per PRD): QR generation/email delivery (Power Automate's job, unchanged), automatic List↔app sync (manual export only), login/access control (intentionally none), multi-event historical analytics.

## 2. Test Environment & Data

- Deployed Vercel URL (or `npm run dev` against the live Neon Postgres) — not a mocked backend, since the DB-integration behavior itself is what SIT is checking.
- At least 2 phones for camera testing: one Android/Chrome, one iOS/Safari (`html5-qrcode`'s camera permission and autofocus behavior differs between the two — PRD explicitly calls out "akses dari browser HP").
- Test dataset: the existing `data/dummy_participants.csv` (10 rows: 9 Confirmed across 3 tracks + 1 Waiting List) and its matching `data/qr_codes/*.png` — good for functional passes, but **too small to exercise the ≥70% Open Gate threshold or a 10-panitia concurrency test meaningfully**. Before SIT/UAT, generate a second batch of ~30–50 dummy rows spread unevenly across the 3 tracks (some tracks near 70%, some just under, some just over) so the gate boundary and the load scenarios are actually being tested, not assumed.
- A way to reset test data between runs (re-running `/api/import` replaces `event_config`; check-in state itself is per-`qr_value` row, so re-importing the same UniqueCodes without clearing `checked_in_at` will make already-checked-in rows look pre-checked-in for the next test pass — plan for a DB reset step, e.g. `DELETE FROM participants;` between SIT rounds).

## 3. Entry / Exit Criteria

**Entry**: latest build deployed, `POSTGRES_URL` connected (not `[SENSITIVE]` placeholder), schema auto-migrates cleanly on first request, test dataset + QR images ready, two test phones available.

**Exit**: every SIT case below at Critical/High priority passes; every UAT scenario is accepted by an actual Panitia Check-in and Event Leader stand-in; every row in the PRD's Success Metrics table is checked off with real evidence, not assumption.

## 4. SIT Scenarios (integration-level)

| # | Area | Scenario | Expected result | Priority |
|---|------|----------|------------------|----------|
| SIT-01 | Import | Upload a CSV matching the List export schema | Columns auto-detected or manually mapped, preview shown, rows land in `participants` with correct `constraint_value` | Critical |
| SIT-02 | Import | CSV contains a non-`Confirmed` row (e.g. Waiting List) | Row shown struck-through in preview, excluded from import by default | High |
| SIT-03 | Import | Malformed/empty file, or DB unreachable during import | A readable JSON error message, never a blank body / "Unexpected end of JSON input" (this is a regression check — it broke before) | Critical |
| SIT-04 | Check-in API | POST `/api/checkin` with a fresh, unused `qr_value` | `status: success`, `checked_in_at` and `checked_in_device` set on that row | Critical |
| SIT-05 | Check-in API | POST the same `qr_value` twice, sequentially | Second call returns `status: duplicate` with the *original* check-in time/device, not overwritten | Critical |
| SIT-06 | Check-in API — **race condition** | POST the same `qr_value` from two clients at the same instant (the PRD flags this as an unresolved risk — two panitia at two gates scanning the same code) | Exactly one request wins (`success`), the other gets `duplicate`; never both `success`, never a lost update. This exercises the atomic `UPDATE ... WHERE checked_in_at IS NULL RETURNING *` — worth a scripted concurrent-request test, not just manual double-tapping | Critical |
| SIT-07 | Check-in API | POST an unregistered `qr_value` | `status: not_found`, no row created | High |
| SIT-08 | Check-in API | POST with missing/empty `qr_value` | `400` with a JSON error, no server crash | Medium |
| SIT-09 | Check-in API | Simulate DB connection failure mid-request | JSON error body with the friendly "check `POSTGRES_URL`" message, not an empty 500 (regression check) | High |
| SIT-10 | Stats API | Drive check-ins until all tracks cross the 70% threshold at slightly different times | `canOpenGate` flips to `true` only once *every* track with `total > 0` is at or above 70% — test the boundary (69% vs 70%) and a track with 0 participants (should not block the gate) | Critical |
| SIT-11 | Stats API | Compare `/api/stats` per-track counts against a manual DB count after a batch of scans | Numbers match exactly | High |
| SIT-12 | Dashboard polling | Leave Dashboard open, background the tab/screen, bring it back | Polling (4s interval) pauses while hidden and resumes immediately on return — no wasted requests, no stale data shown as if live | Medium |
| SIT-13 | Dashboard polling | Cut network mid-poll, then restore it | "Live" pill switches to "Offline" promptly, then back to "Live" — never a silently frozen count with no indicator | High |
| SIT-14 | Scanner ↔ camera | Real device scans a printed/on-screen QR | `html5-qrcode` decodes it, value is trimmed/uppercased before hitting `/api/checkin`, matches even if the printed code has stray whitespace | Critical |
| SIT-15 | Scanner ↔ camera | Deny camera permission | Error state with retry button and manual-entry fallback, no unhandled exception | High |
| SIT-16 | Manual entry | Type a code in mixed case | Routes through the same `/api/checkin` logic and normalization as a camera scan, identical 3 outcomes | Medium |
| SIT-17 | Reusability | Re-run Import with a differently-named constraint column (e.g. "Divisi" instead of "Track") | `event_config.constraint_label` updates, and both Scanner result card and Dashboard chart show the new label without a code change — this is the PRD's "reusable for future events" requirement made concrete | High |
| SIT-18 | Cross-browser | Same scan flow on Android Chrome and iOS Safari | Both work; note any camera-permission-prompt or autofocus differences | High |

## 5. UAT Scenarios (by role, mapped to PRD personas)

### Panitia Check-in

| # | Scenario | Expected result |
|---|----------|------------------|
| UAT-01 | Happy path: open link → Home → Scanner → allow camera → scan a valid QR | Camera view stays visible the whole time; "Check-in Berhasil" (green) plus name/company/track appears **below** the camera, not covering it, within 5–7s, then auto-resumes scanning with no manual tap |
| UAT-02 | Scan an already-checked-in QR | "Sudah Check-in" (amber) with original check-in time + device shown |
| UAT-03 | Scan/type an unregistered code | "Tidak Terdaftar" (red), instructs sending the participant to the helpdesk table |
| UAT-04 | Deny camera permission | Clear Indonesian error message, a retry button, and manual entry still available |
| UAT-05 | Manual code entry, mixed case | Same three outcomes as scanning |
| UAT-06 | Queue flow | No manual tap needed between scans — panitia can point at the next participant immediately after the result appears, confirming it won't bottleneck the line |
| UAT-07 | Session counter | The "sesi ini" counter in the header increments on each successful check-in |

### Event Leader

| # | Scenario | Expected result |
|---|----------|------------------|
| UAT-08 | Open link → Home → Dashboard | Portrait layout appropriate for a phone |
| UAT-09 | Any track under 70% | "Belum Bisa Untuk Open Gate" banner at the top |
| UAT-10 | Drive check-ins until all tracks ≥70% | Banner flips to "Sudah Bisa Open Gate" automatically within one polling cycle (~4s), no manual refresh |
| UAT-11 | Per-track bar chart | Matches actual check-in counts per track |
| UAT-12 | Placeholder area (future QR form) | Visibly a placeholder, clearly non-functional, doesn't confuse the Event Leader into thinking it's broken |
| UAT-13 | Venue connection drops | "Offline" indicator is obvious, not a silently stale number |

### Panitia Admin (data setup)

| # | Scenario | Expected result |
|---|----------|------------------|
| UAT-14 | Upload the real List export, map columns | Waiting List rows visibly excluded before import; confirmation of how many rows were imported |
| UAT-15 | Re-upload after a data correction | No duplicate participant rows from the same UniqueCode |

### Cross-cutting

| # | Scenario | Expected result |
|---|----------|------------------|
| UAT-16 | 3+ devices scanning concurrently from different tracks | No cross-talk, no double check-ins, dashboard reflects all of them |
| UAT-17 | Full demo per PRD's first Success Metric | Upload data → scan a valid/duplicate/unregistered sample → Dashboard updates accordingly, run as one unbroken walkthrough |

## 6. Gaps to resolve before sign-off

These are PRD "Open Questions" that UAT will otherwise surface as surprises:

- **No export of check-in results exists yet.** If the Event Leader expects to pull a CSV of who checked in, that's not built — confirm whether it's actually needed for 7 Oktober or can wait.
- **Open Gate threshold (70%) has no UI to change it.** It's stored per-event in `event_config.open_gate_threshold_pct` and defaults to 70, but nothing in the app lets someone edit it — today it's still effectively hardcoded from a user's perspective.
- **Race-condition behavior (SIT-06) is implemented (atomic SQL update) but has not been load-tested with real concurrent devices** — worth doing at least once before relying on it at the door with ~10 panitia.
- **No login/access control**, confirmed intentional per PRD scope — make sure that's still the accepted decision this close to the event.

---
*Status: DRAFT — pending a SIT/UAT execution pass before the 7 Oktober event.*
