# System Design: QR Check-in Web App

**Source PRD**: `docs/PRD.md`

## 1. Requirements Gathering

### Functional Requirements
- One Home page routes to two sessions: **Scanner** (Panitia Check-in) and **Dashboard** (Event Leader) — no login, shared link.
- **Setup (once, before event)**: upload exported Microsoft List file, map columns (QR value / name / company / constraint=Track).
- **Scanner session**: request camera permission → decode QR in-browser → atomic check-in against dataset → show result card (unique code, name, company, Track) for **5–7 seconds** → auto-reset for the next scan (no manual tap needed).
- **Dashboard session** (portrait/vertical, phone-first):
  1. Top banner: **"Sudah Bisa Open Gate"** / **"Belum Bisa Untuk Open Gate"**, true only when all 3 tracks have reached the check-in threshold (default 70%).
  2. Below it: a simple horizontal bar chart, one bar per Track, showing check-in progress.
  3. Below that: a **reserved placeholder** for a future QR code linking to an additional form — non-functional in this MVP.
- "Constraint" column (Track, for this event) stays configurable, not hardcoded, for reuse in future events.

### Non-Functional Requirements
- Mobile-first: both sessions used from a phone browser (not a native app); Dashboard is explicitly portrait.
- Online architecture, deployed on Vercel (Pro plan, per prior decision).
- Scale: ~10 concurrent Panitia Check-in sessions + 1–3 Event Leader dashboard viewers. Low volume — hundreds to low-thousands of participants.
- Scan-to-result should feel instant (no perceptible delay that would back up the door queue).
- No auth for MVP — small trusted group accessing via a shared link.

### Constraints
- Solo build, same-day demo deadline, real event 7 Oktober.
- Greenfield — no existing codebase to build on.
- Vercel Postgres must be provisioned by the user from their own Vercel dashboard — cannot be automated from this session.
- Source data is a manual, point-in-time export from Microsoft List (no live sync).

## 2. High-Level Design

```
                         ┌─────────────────────────┐
                         │         Home ( / )        │
                         │   [ Scanner ]  [ Dashboard ]│
                         └────────────┬───────────────┘
                     ┌────────────────┴─────────────────┐
                     ▼                                   ▼
         ┌─────────────────────┐             ┌───────────────────────────┐
         │  /scan  (Panitia)     │             │  /dashboard  (Event Leader) │
         │  camera → decode QR   │             │  portrait: banner + bars   │
         │  show result 5–7s     │             │  + QR placeholder (future) │
         └──────────┬────────────┘             └────────────┬───────────────┘
                    │ POST {qr_value}                        │ GET (poll every few s)
                    ▼                                        ▼
         ┌─────────────────────────┐             ┌───────────────────────────┐
         │  POST /api/checkin        │             │  GET /api/stats             │
         │  atomic UPDATE ... WHERE   │             │  GROUP BY constraint_value  │
         │  checked_in_at IS NULL     │             │  + gate recommendation      │
         │  RETURNING *               │             └────────────┬───────────────┘
         └──────────────┬─────────────┘                          │
                        │                                        │
                        └───────────────────┬────────────────────┘
                                             ▼
                              ┌─────────────────────────────┐
                              │      Vercel Postgres           │
                              │   participants, event_config   │
                              └─────────────────────────────┘
                                             ▲
                                             │ POST (one-time setup)
                              ┌─────────────────────────────┐
                              │  /upload → /api/import          │
                              │  parse xlsx/csv + column mapping │
                              └─────────────────────────────┘
```

**Data flow**
1. Before the event, a panitia uploads the exported file at `/upload`, mapping columns → `/api/import` populates `participants` + `event_config`.
2. During the event, Panitia Check-in opens `/scan`; each decoded QR POSTs to `/api/checkin`, which does an atomic DB update and returns a validated/duplicate/not-found result rendered for 5–7 seconds.
3. The Event Leader opens `/dashboard`, which polls `/api/stats` every few seconds to render the gate recommendation and bar chart.

**API contracts (informal)**
- `POST /api/import` → `{ mapping: {qrColumn, nameColumn, companyColumn, constraintColumn}, rows: [...] }` → `{ imported: number }`
- `POST /api/checkin` → `{ qr_value }` → `{ status: "success" | "duplicate" | "not_found", participant?: { name, company, constraint_value, checked_in_at } }`
- `GET /api/stats` → `{ tracks: [{ label, checkedIn, total, pct }], canOpenGate: boolean, thresholdPct: number }`

**Storage choice**: Vercel Postgres (Neon-backed), chosen over Vercel KV — check-in needs an atomic conditional `UPDATE ... WHERE checked_in_at IS NULL`, and the dashboard needs a `GROUP BY` aggregation. Both are native SQL operations that would require manual locking/aggregation logic in a plain key-value store.

## 3. Deep Dive

### Data model
```sql
CREATE TABLE participants (
  id serial PRIMARY KEY,
  qr_value text UNIQUE NOT NULL,
  name text,
  company text,
  constraint_value text,       -- "Track 1" / "Track 2" / "Track 3" for this event
  raw_data jsonb,               -- full original imported row, for future export flexibility
  checked_in_at timestamptz,
  created_at timestamptz DEFAULT now()
);

CREATE TABLE event_config (
  id serial PRIMARY KEY,
  constraint_label text,          -- e.g. "Track"
  qr_column_name text,
  name_column_name text,
  company_column_name text,
  constraint_column_name text,
  open_gate_threshold_pct integer DEFAULT 70,
  updated_at timestamptz DEFAULT now()
);
```

### Check-in endpoint (race-safe by construction)
```sql
UPDATE participants
SET checked_in_at = now()
WHERE qr_value = $1 AND checked_in_at IS NULL
RETURNING *;
```
If 0 rows are affected, a follow-up `SELECT ... WHERE qr_value = $1` distinguishes "already checked in" (⚠️ duplicate — show the original timestamp) from "not found" (❌ unregistered/invalid QR). Exactly one request can ever win the race between two panitia scanning the same QR near-simultaneously — no separate lock required.

### Stats / gate-recommendation endpoint
```sql
SELECT constraint_value,
       count(*) FILTER (WHERE checked_in_at IS NOT NULL) AS checked_in,
       count(*) AS total
FROM participants
GROUP BY constraint_value;
```
`canOpenGate` = true only when **every** track's `checked_in / total >= threshold_pct` (threshold read from `event_config`, defaulting to 70%).

### Caching strategy
None needed at this scale (low-thousands of rows, ~10 scanners, a few dashboard viewers) — `/api/stats` is cheap enough to run on every poll. Revisit only if participant counts or dashboard viewers grow by orders of magnitude.

### Error handling & retry
- The scanner always resolves to one of three states — ✅ valid, ⚠️ duplicate, ❌ not found — plus a distinct "network error, retry" state so a flaky connection never silently drops a check-in.
- Dashboard polling failures retry silently on the next tick rather than flashing an error every few seconds — it's a passive glance-at display, not an action screen.

## 4. Scale & Reliability
- **Load estimate**: hundreds to low-thousands of participants, ~10 concurrent scanner sessions, 1–3 dashboard viewers — comfortably within Vercel serverless + Postgres Pro-tier limits without special tuning.
- **Scaling**: horizontal scaling of the app is automatic (serverless functions scale per request); the only shared state is Postgres, which handles this concurrency trivially.
- **Failover**: if Postgres is briefly unreachable, `/api/checkin` surfaces a clear retryable error rather than silently failing a check-in.
- **Monitoring**: for a one-day event, Vercel's built-in function logs are sufficient — no dedicated monitoring stack needed at this scale.

## 5. Trade-off Analysis

| Decision | Chose | Alternative | Why |
|---|---|---|---|
| Storage | Vercel Postgres | Vercel KV / Redis | Atomic conditional UPDATE + GROUP BY aggregation are native SQL; KV would need manual locking and in-app aggregation |
| Auth | None (open shared link) | Login / shared PIN | ~10 trusted panitia, one-day event — login adds setup friction with no real payoff at this scale; revisit if the link ever leaks |
| Dashboard refresh | Polling every few seconds | WebSocket / SSE push | Simpler to build under a same-day deadline; indistinguishable from push at this data volume and viewer count |
| Column mapping | Configurable at upload time | Hardcoded column names | Real Microsoft List export headers aren't known in advance; mapping avoids a brittle assumption and enables reuse for future events |
| Scan result timing | Fixed 5–7s auto-dismiss | Manual dismiss only | Balances readability (panitia can visually confirm identity) against queue throughput (no manual tap needed) |

### What to revisit as the system grows
- Multiple simultaneous events → `event_config` becomes a per-event row instead of a singleton.
- Guest lists growing to tens of thousands → index `constraint_value`, consider light caching on `/api/stats`.
- Event Leaders wanting live push instead of polling → Postgres `LISTEN/NOTIFY` or a WebSocket layer.
- Tighter access control needed → a lightweight shared-PIN gate per role, short of full user accounts.
- The QR placeholder on the Dashboard becomes real → design its form + API contract as its own follow-up milestone once the form exists.

---
*Status: DRAFT — companion to the PRD, informs the next `/plan` revision before implementation continues.*
