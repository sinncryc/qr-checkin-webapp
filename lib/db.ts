import { sql } from '@vercel/postgres';
import { unstable_noStore as noStore } from 'next/cache';

let initialized = false;

/**
 * Idempotently creates the schema if it doesn't exist yet.
 * Safe to call on every request - CREATE TABLE IF NOT EXISTS is a no-op after the first run.
 */
export async function ensureSchema() {
  // @vercel/postgres queries go through fetch(); in GET handlers Next.js 14 stores those in the
  // Data Cache, so /api/stats kept returning a frozen snapshot while check-ins (POST) were fresh.
  // Every DB entry point calls this first, so opting out here covers all of them.
  noStore();
  if (initialized) return;

  await sql`
    CREATE TABLE IF NOT EXISTS participants (
      id serial PRIMARY KEY,
      qr_value text UNIQUE NOT NULL,
      name text,
      company text,
      constraint_value text,
      raw_data jsonb,
      checked_in_at timestamptz,
      created_at timestamptz DEFAULT now()
    );
  `;

  // Added after the first version of the schema - safe to run on existing tables.
  await sql`ALTER TABLE participants ADD COLUMN IF NOT EXISTS checked_in_device text;`;
  await sql`ALTER TABLE participants ADD COLUMN IF NOT EXISTS checked_in_staff text;`;

  await sql`
    CREATE TABLE IF NOT EXISTS event_config (
      id serial PRIMARY KEY,
      constraint_label text DEFAULT 'Track',
      qr_column_name text,
      name_column_name text,
      company_column_name text,
      constraint_column_name text,
      open_gate_threshold_pct integer DEFAULT 70,
      updated_at timestamptz DEFAULT now()
    );
  `;
  // Header order of the imported file (jsonb objects don't keep key order), used by the export.
  await sql`ALTER TABLE event_config ADD COLUMN IF NOT EXISTS columns jsonb;`;
  // Event settings (Admin → Pengaturan Acara). Defaults keep the original KM FEST behaviour.
  await sql`
    ALTER TABLE event_config
      ADD COLUMN IF NOT EXISTS event_name text,
      ADD COLUMN IF NOT EXISTS event_date text,
      ADD COLUMN IF NOT EXISTS gate_enabled boolean DEFAULT true,
      ADD COLUMN IF NOT EXISTS checkout_enabled boolean DEFAULT true,
      ADD COLUMN IF NOT EXISTS extra_column text,
      ADD COLUMN IF NOT EXISTS extra_label text;
  `;

  initialized = true;
}

export type Participant = {
  id: number;
  qr_value: string;
  name: string | null;
  company: string | null;
  constraint_value: string | null;
  checked_in_at: string | null;
  checked_in_device: string | null;
  checked_in_staff?: string | null;
};

export type EventConfig = {
  id: number;
  constraint_label: string;
  qr_column_name: string | null;
  name_column_name: string | null;
  company_column_name: string | null;
  constraint_column_name: string | null;
  open_gate_threshold_pct: number;
  columns: string[] | null;
  event_name: string | null;
  event_date: string | null;
  gate_enabled: boolean | null;
  checkout_enabled: boolean | null;
  extra_column: string | null; // null = follow the group column, '' = none
  extra_label: string | null;
};

export async function getEventConfig(): Promise<EventConfig | null> {
  await ensureSchema();
  const { rows } = await sql<EventConfig>`SELECT * FROM event_config ORDER BY id DESC LIMIT 1;`;
  return rows[0] ?? null;
}

/** The event config as the UI needs it, with defaults filled in. */
export type Settings = {
  eventName: string;
  eventDate: string;
  grouped: boolean;      // a group column (Track/Kelas/Sesi) was mapped at import
  groupLabel: string;
  gateEnabled: boolean;
  thresholdPct: number;
  checkoutEnabled: boolean;
  extraColumn: string;   // third field on the scan result; '' = none
  extraLabel: string;
  columns: string[];     // headers of the imported file, in order
};

export async function getSettings(): Promise<Settings> {
  const c = await getEventConfig();
  const group = c?.constraint_column_name || '';
  const groupLabel = c?.constraint_label || 'Track';
  const extra = c?.extra_column ?? group;
  return {
    eventName: c?.event_name || 'Check-in Acara',
    eventDate: c?.event_date || '',
    grouped: Boolean(group),
    groupLabel,
    gateEnabled: c?.gate_enabled ?? true,
    thresholdPct: c?.open_gate_threshold_pct ?? 70,
    checkoutEnabled: c?.checkout_enabled ?? true,
    extraColumn: extra,
    extraLabel: c?.extra_label || (extra === group ? groupLabel : extra),
    columns: c?.columns ?? [],
  };
}

/** What a scanner may see of a participant: never raw_data, only the configured third field. */
export function scanView<T extends { raw_data?: unknown }>(row: T, s: Settings) {
  const { raw_data, ...rest } = row;
  const value = s.extraColumn ? String((raw_data as Record<string, unknown> | null)?.[s.extraColumn] ?? '').trim() : '';
  return { ...rest, extra: s.extraColumn ? { label: s.extraLabel, value: value || null } : null };
}

/**
 * Writes event_config fields on the single config row, creating it on first use.
 * `set` must be a constant written in our code (column names); every value goes through `values`.
 */
export async function updateConfig(set: string, values: unknown[]) {
  await ensureSchema();
  const { rowCount } = await sql.query(
    `UPDATE event_config SET ${set}, updated_at = now() WHERE id = (SELECT id FROM event_config ORDER BY id DESC LIMIT 1)`,
    values,
  );
  if (!rowCount) {
    await sql`INSERT INTO event_config DEFAULT VALUES;`;
    await updateConfig(set, values);
  }
}
