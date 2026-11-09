import { NextRequest, NextResponse } from 'next/server';
import { sql } from '@vercel/postgres';
import { withJsonErrors } from '@/lib/api';
import { getSettings, scanView } from '@/lib/db';
import { claimNo, ensureVoucherSchema } from '@/lib/voucher';

export const dynamic = 'force-dynamic';

/**
 * Check-out, same contract as /api/checkin: body { qr_value, device, staff },
 * status success | duplicate | not_checked_in | not_found. `checkout` carries the recorded time and officer.
 * Only participants who checked in at the entrance can check out.
 */
async function handlePOST(req: NextRequest) {
  await ensureVoucherSchema();

  let body: { qr_value?: string; device?: string; staff?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ status: 'error', message: 'Invalid JSON body' }, { status: 400 });
  }
  const qrValue = (body.qr_value || '').trim().toUpperCase();
  const device = (body.device || '').trim().slice(0, 64) || null;
  const staff = (body.staff || '').trim().slice(0, 60) || null;
  if (!qrValue) return NextResponse.json({ status: 'error', message: 'qr_value is required' }, { status: 400 });

  // Only the fields the scanner shows; email/WhatsApp in raw_data stay server-side.
  const { rows } = await sql<{ id: number; qr_value: string; name: string | null; company: string | null; raw_data: unknown; checked_in_at: string | null }>`
    SELECT id, qr_value, name, company, raw_data, checked_in_at
    FROM participants WHERE qr_value = ${qrValue} LIMIT 1;
  `;
  if (!rows[0]) return NextResponse.json({ status: 'not_found' });
  const { id, ...row } = rows[0];
  const participant = scanView(row, await getSettings());
  if (!participant.checked_in_at) return NextResponse.json({ status: 'not_checked_in', participant });

  // UNIQUE(participant_id) makes this atomic: of two devices scanning at once, one inserts.
  type Row = { id: number; staff_name: string | null; claimed_at: string };
  const { rows: inserted } = await sql<Row>`
    INSERT INTO voucher_claims (participant_id, staff_name, device) VALUES (${id}, ${staff}, ${device})
    ON CONFLICT (participant_id) DO NOTHING
    RETURNING id, staff_name, claimed_at;
  `;
  const c = inserted[0] ?? (await sql<Row>`
    SELECT id, staff_name, claimed_at FROM voucher_claims WHERE participant_id = ${id};
  `).rows[0];

  return NextResponse.json({
    status: inserted[0] ? 'success' : 'duplicate',
    participant,
    checkout: { no: claimNo(c.id), by: c.staff_name, at: c.claimed_at },
  });
}

export const POST = withJsonErrors(handlePOST);
