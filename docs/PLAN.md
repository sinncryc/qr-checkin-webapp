# Plan: QR Check-in Web App — Demo Scan & Check-in Dasar

**Source PRD**: `docs/PRD.md`
**Selected Milestone**: 1 — Demo scan & check-in dasar (with a head start on Milestone 2's Track dashboard, since a meaningful demo needs both together)
**Complexity**: Medium

## Summary
Build a greenfield Next.js web app, deployed on Vercel, that lets panitia (1) upload the participant dataset exported from Microsoft List, mapping columns to QR value / name / constraint (Track), (2) scan participant QR codes from a phone browser and validate them against that dataset with atomic duplicate-check-in prevention, and (3) see a live count of check-ins grouped by the constraint column. No existing codebase to mirror — this is a new project.

## Patterns to Mirror
No similar code exists in this workspace. This is a greenfield build, so the tasks below establish the initial conventions rather than following existing ones.

## Files to Change
| File | Action | Why |
|---|---|---|
| `package.json`, `tsconfig.json`, `next.config.js` | CREATE | Next.js 14 (App Router) + TypeScript project scaffold, deployable to Vercel |
| `.env.example` | CREATE | Documents required `POSTGRES_URL` connection string |
| `lib/db.ts` | CREATE | Postgres client (`@vercel/postgres`) + idempotent schema init (`CREATE TABLE IF NOT EXISTS`) |
| `app/layout.tsx`, `app/page.tsx` | CREATE | Root layout + home page with links to Upload / Scan / Dashboard |
| `app/upload/page.tsx` | CREATE | Upload exported file, map columns (QR value / name / constraint), preview, confirm import |
| `app/api/import/route.ts` | CREATE | Server route: parses uploaded rows, writes to `participants`, updates `event_config` |
| `app/scan/page.tsx` | CREATE | Mobile-first camera QR scanner UI, shows valid / duplicate / not-found result per scan |
| `app/api/checkin/route.ts` | CREATE | Atomic check-in: single `UPDATE ... WHERE checked_in_at IS NULL RETURNING *` to avoid race conditions between panitia |
| `app/dashboard/page.tsx` | CREATE | Live check-in counts grouped by constraint value (Track A/B/C) |
| `app/api/stats/route.ts` | CREATE | Returns check-in counts grouped by `constraint_value` |
| `README.md` | CREATE | Setup steps: provision Vercel Postgres, env vars, deploy |

## Tasks

### Task 1: Scaffold the Next.js project
- **Action**: `npx create-next-app@latest` (TypeScript, App Router, no Tailwind requirement but fine to include for speed), commit a clean baseline.
- **Mirror**: N/A (first file in the project — this becomes the pattern for later tasks).
- **Validate**: `npm run dev` starts without error; home page loads.

### Task 2: Data model & Postgres client
- **Action**: Create `lib/db.ts` using `@vercel/postgres`. Define two tables via `CREATE TABLE IF NOT EXISTS`, run once on first request (or via a small `scripts/init-db.ts` invoked manually):
  - `participants(id serial PK, qr_value text UNIQUE NOT NULL, name text, constraint_value text, raw_data jsonb, checked_in_at timestamptz, created_at timestamptz DEFAULT now())`
  - `event_config(id serial PK, constraint_label text, qr_column_name text, name_column_name text, constraint_column_name text, updated_at timestamptz DEFAULT now())`
- **Mirror**: N/A — establishes the schema pattern other routes will query against.
- **Validate**: Run init script locally against a Vercel Postgres (or local Postgres) instance; confirm both tables exist via `\dt`.

### Task 3: Upload & column-mapping flow
- **Action**: `app/upload/page.tsx` lets panitia pick the exported file (`.xlsx`/`.csv`), parses it client-side with `xlsx` (SheetJS) to read headers + preview rows, and lets the user map: "which column is the unique QR code value", "which column is name", "which column is the constraint (e.g. Track)". On confirm, POSTs parsed rows + mapping to `app/api/import/route.ts`, which truncates and reloads `participants` and upserts the single `event_config` row.
- **Mirror**: N/A.
- **Validate**: Upload a synthetic sample file (e.g. `qr_value,name,track` columns with 5 fake rows) and confirm `participants` table has 5 rows with correct `constraint_value`.

### Task 4: QR scan + atomic check-in
- **Action**: `app/scan/page.tsx` uses `html5-qrcode` to access the phone camera and decode QR codes in-browser. On each decode, POST `{ qr_value }` to `app/api/checkin/route.ts`, which runs:
  ```sql
  UPDATE participants SET checked_in_at = now()
  WHERE qr_value = $1 AND checked_in_at IS NULL
  RETURNING *;
  ```
  If 0 rows affected, run a second lookup by `qr_value` alone to distinguish "already checked in" (show original timestamp) from "not found in dataset" (unregistered/invalid QR). Show a large, unambiguous ✅ / ⚠️ / ❌ result on screen after every scan.
- **Mirror**: N/A.
- **Validate**: Manually test three cases — a valid unscanned QR (✅), the same QR scanned again (⚠️ duplicate with original time), and a QR value not in the dataset (❌ not found).

### Task 5: Track dashboard (bridges into Milestone 2)
- **Action**: `app/api/stats/route.ts` returns `SELECT constraint_value, count(*) FILTER (WHERE checked_in_at IS NOT NULL) AS checked_in, count(*) AS total FROM participants GROUP BY constraint_value`. `app/dashboard/page.tsx` polls this every few seconds and renders a simple per-Track count (checked-in / total), reusing the constraint label from `event_config`.
- **Mirror**: N/A.
- **Validate**: After checking in a few participants across different constraint values via Task 4, confirm the dashboard counts match reality.

### Task 6: Deployment & manual prerequisite
- **Action**: Push to Vercel (`vercel --prod` or Git-connected deploy). **User must first provision a Postgres database from the Vercel dashboard (Storage → Postgres) and let Vercel inject `POSTGRES_URL` into the project's env vars** — this step needs the user's own Vercel account access and cannot be done from here.
- **Mirror**: N/A.
- **Validate**: Visit the deployed `/scan` URL on an actual phone browser over HTTPS and confirm the camera permission prompt appears and scanning works end-to-end against the deployed database.

## Validation
```bash
npm install
npm run dev        # local check of all three pages
npm run build       # confirms production build succeeds before deploying
```
Manual QA checklist (run before calling the demo done):
- [ ] Upload sample dataset → rows appear correctly mapped
- [ ] Scan valid QR → ✅ and dashboard count increments
- [ ] Re-scan same QR → ⚠️ duplicate, original time shown, count does NOT increment again
- [ ] Scan unknown QR → ❌ not found
- [ ] Dashboard totals match manual count across all constraint values (Track 1/2/3)

## Risks
| Risk | Likelihood | Mitigation |
|---|---|---|
| Vercel Postgres provisioning needs the user's own dashboard access — cannot be automated from here | High | Flag early as Task 6's first sub-step; everything else can be built and tested against a local/dev Postgres in the meantime |
| Camera QR scanning requires HTTPS and camera permission — behaves inconsistently in in-app browsers (e.g. embedded WebViews) | Medium | Test on the actual phones/browsers panitia will use before the event; tell them to open the link in Safari/Chrome directly, not an embedded webview |
| Unknown exact column headers in the real Microsoft List export | Medium | Column-mapping UI in Task 3 avoids hardcoding header names |
| Race condition between two panitia scanning the same QR near-simultaneously | Medium | Task 4's single atomic `UPDATE ... WHERE checked_in_at IS NULL` guarantees only one request wins, no separate lock needed |
| Timeline: full build in one day | High | Tasks are ordered so Task 1–4 alone already produce a demoable core flow if Task 5 (dashboard) runs short on time |

## Acceptance
- [ ] All tasks complete
- [ ] Manual QA checklist passes
- [ ] Deployed URL works end-to-end from a real phone over the internet
