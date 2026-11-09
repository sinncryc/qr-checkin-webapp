import { NextResponse } from 'next/server';
import { sql } from '@vercel/postgres';
import { withJsonErrors } from '@/lib/api';
import { getSettings } from '@/lib/db';
import { ensureVoucherSchema } from '@/lib/voucher';

export const dynamic = 'force-dynamic';

/** Check-out progress: totals for the tablet counter, per-track rows for the leader dashboard. */
async function handleGET() {
  await ensureVoucherSchema();
  const s = await getSettings();

  const { rows } = await sql<{ label: string | null; total: string; checked_in: string; checked_out: string }>`
    SELECT p.constraint_value AS label, count(*) AS total,
           count(p.checked_in_at) AS checked_in, count(c.id) AS checked_out
    FROM participants p LEFT JOIN voucher_claims c ON c.participant_id = p.id
    GROUP BY p.constraint_value ORDER BY p.constraint_value;
  `;
  const { rows: last } = await sql<{ last: string | null }>`SELECT max(claimed_at) AS last FROM voucher_claims;`;

  const tracks = rows.map((r) => ({
    label: r.label || '(tanpa label)',
    total: Number(r.total),
    checkedIn: Number(r.checked_in),
    checkedOut: Number(r.checked_out),
  }));
  const sum = (k: 'total' | 'checkedIn' | 'checkedOut') => tracks.reduce((n, t) => n + t[k], 0);

  return NextResponse.json({
    total: sum('total'),
    claimed: sum('checkedOut'),
    checkedIn: sum('checkedIn'),
    tracks,
    constraintLabel: s.groupLabel,
    grouped: s.grouped,
    eventName: s.eventName,
    lastCheckOut: last[0]?.last ?? null,
  });
}

export const GET = withJsonErrors(handleGET);
