import { NextRequest, NextResponse } from 'next/server';
import { sql } from '@vercel/postgres';
import { withJsonErrors } from '@/lib/api';
import { claimNo, ensureVoucherSchema } from '@/lib/voucher';

export const dynamic = 'force-dynamic';

/**
 * Check-out in one step: QR scan or typed registration ID -> record check-out -> result.
 * status: success | already | matches (name search when the ID isn't found) | not_found.
 * Returns only what the tablet shows; WhatsApp/email stay server-side (exports only).
 */
async function handlePOST(req: NextRequest) {
  await ensureVoucherSchema();

  let body: { query?: unknown; staff?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ status: 'error', message: 'Invalid JSON body' }, { status: 400 });
  }
  const query = String(body.query ?? '').trim();
  const staff = String(body.staff ?? '').trim().slice(0, 60) || null;
  if (!query) return NextResponse.json({ status: 'error', message: 'query is required' }, { status: 400 });

  const { rows } = await sql<{
    id: number; qr_value: string; name: string | null; company: string | null; track: string | null; checked_in_at: string | null;
  }>`
    SELECT id, qr_value, name, company, constraint_value AS track, checked_in_at
    FROM participants WHERE qr_value = ${query.toUpperCase()} LIMIT 1;
  `;
  const participant = rows[0];

  if (!participant) {
    // Fallback for unreadable QR: name search, escaped so % and _ are literal.
    if (query.length >= 3) {
      const like = `%${query.replace(/[\\%_]/g, (m) => '\\' + m)}%`;
      const { rows: matches } = await sql`
        SELECT qr_value, name, company, constraint_value AS track
        FROM participants WHERE name ILIKE ${like}
        ORDER BY name LIMIT 8;
      `;
      if (matches.length) return NextResponse.json({ status: 'matches', matches });
    }
    return NextResponse.json({ status: 'not_found', query });
  }

  // UNIQUE(participant_id) makes this atomic: of two tablets scanning at once, one inserts.
  const { rows: inserted } = await sql<{ id: number; staff_name: string | null; claimed_at: string }>`
    INSERT INTO voucher_claims (participant_id, staff_name) VALUES (${participant.id}, ${staff})
    ON CONFLICT (participant_id) DO NOTHING
    RETURNING id, staff_name, claimed_at;
  `;
  const { rows: existing } = inserted[0] ? { rows: inserted } : await sql<{ id: number; staff_name: string | null; claimed_at: string }>`
    SELECT id, staff_name, claimed_at FROM voucher_claims WHERE participant_id = ${participant.id};
  `;
  const c = existing[0];

  return NextResponse.json({
    status: inserted[0] ? 'success' : 'already',
    participant,
    checkout: { no: claimNo(c.id), staff: c.staff_name, at: c.claimed_at },
  });
}

export const POST = withJsonErrors(handlePOST);
