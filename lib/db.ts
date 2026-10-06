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
};

export async function getEventConfig(): Promise<EventConfig | null> {
  await ensureSchema();
  const { rows } = await sql<EventConfig>`SELECT * FROM event_config ORDER BY id DESC LIMIT 1;`;
  return rows[0] ?? null;
}
