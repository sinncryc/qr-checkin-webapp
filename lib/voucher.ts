import { sql } from '@vercel/postgres';
import { ensureSchema } from './db';

let ready = false;

/**
 * One row per claim. UNIQUE on participant_id = one voucher per person, UNIQUE on
 * voucher_code = a card can't be handed out twice; both are enforced by Postgres, so two
 * tablets saving at the same moment can't both win.
 * No foreign key on purpose: deleting/re-importing participants must never silently wipe
 * signed claims.
 */
export async function ensureVoucherSchema() {
  await ensureSchema();
  if (ready) return;
  await sql`
    CREATE TABLE IF NOT EXISTS voucher_claims (
      id serial PRIMARY KEY,
      participant_id integer UNIQUE NOT NULL,
      voucher_code text UNIQUE NOT NULL,
      signature text NOT NULL,
      staff_name text,
      claimed_at timestamptz DEFAULT now()
    );
  `;
  ready = true;
}

export const claimNo = (id: number) => `VC-${String(id).padStart(4, '0')}`;

/** Letters, digits and dashes only, uppercase: what the tablet sends and what we store. */
export const normalizeCode = (v: unknown) => String(v ?? '').toUpperCase().replace(/[^A-Z0-9-]/g, '');

// Extra columns live in raw_data (the original Microsoft List row). Header names differ per
// export, so match loosely: lowercase, punctuation stripped, first candidate that has a value.
const key = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
const CANDIDATES = {
  jabatan: ['joblevel', 'jabatan', 'jobtitle', 'position', 'level'],
  posisi: ['functiondepartment', 'posisidivisi', 'posisi', 'divisi', 'department', 'departemen', 'function', 'fungsi'],
  whatsapp: ['whatsapp', 'nowhatsapp', 'nomorwhatsapp', 'nowa', 'wa', 'nohp', 'nomorhp', 'phone', 'telepon'],
  email: ['email', 'emailaddress', 'alamatemail'],
} as const;

export type Details = Record<keyof typeof CANDIDATES, string | null>;

export function details(raw: unknown): Details {
  const entries = raw && typeof raw === 'object' ? Object.entries(raw as Record<string, unknown>) : [];
  const byKey = new Map(entries.map(([k, v]) => [key(k), v]));
  const pick = (cands: readonly string[]) => {
    for (const c of cands) {
      const v = byKey.get(c);
      if (v !== undefined && v !== null && String(v).trim() !== '') return String(v).trim();
    }
    return null;
  };
  return {
    jabatan: pick(CANDIDATES.jabatan),
    posisi: pick(CANDIDATES.posisi),
    whatsapp: pick(CANDIDATES.whatsapp),
    email: pick(CANDIDATES.email),
  };
}

/** "2026-10-07 15:42" in WIB, sortable in Excel. */
export const wibStamp = (iso: string | Date) =>
  new Date(new Date(iso).getTime() + 7 * 3600e3).toISOString().slice(0, 16).replace('T', ' ');

/** "7 Okt 2026, 15.42" for the printed receipt. */
export const wibLong = (iso: string | Date) =>
  new Date(iso).toLocaleString('id-ID', {
    timeZone: 'Asia/Jakarta', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
  });

export type ClaimRow = {
  claim_id: number;
  claimed_at: string;
  voucher_code: string;
  staff_name: string | null;
  signature: string;
  qr_value: string | null;
  name: string | null;
  company: string | null;
  constraint_value: string | null;
  raw_data: unknown;
};

/** All claims, oldest first. LEFT JOIN so a claim survives even if its participant was deleted. */
export async function listClaims(): Promise<ClaimRow[]> {
  await ensureVoucherSchema();
  const { rows } = await sql<ClaimRow>`
    SELECT c.id AS claim_id, c.claimed_at, c.voucher_code, c.staff_name, c.signature,
           p.qr_value, p.name, p.company, p.constraint_value, p.raw_data
    FROM voucher_claims c
    LEFT JOIN participants p ON p.id = c.participant_id
    ORDER BY c.claimed_at, c.id;
  `;
  return rows;
}
