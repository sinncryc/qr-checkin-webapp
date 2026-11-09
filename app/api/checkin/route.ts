import { NextRequest, NextResponse } from 'next/server';
import { sql } from '@vercel/postgres';
import { withJsonErrors } from '@/lib/api';
import { ensureSchema, getSettings, scanView } from '@/lib/db';

async function handlePOST(req: NextRequest) {
  await ensureSchema();

  let body: { qr_value?: string; device?: string; staff?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ status: 'error', message: 'Invalid JSON body' }, { status: 400 });
  }

  // Codes are generated as uppercase (KMF-XXXXXXXX); normalise so typed input matches too.
  const qrValue = (body.qr_value || '').trim().toUpperCase();
  const device = (body.device || '').trim().slice(0, 64) || null;
  const staff = (body.staff || '').trim().slice(0, 60) || null;
  if (!qrValue) {
    return NextResponse.json({ status: 'error', message: 'qr_value is required' }, { status: 400 });
  }

  // Atomic, race-safe check-in: only one concurrent request can ever win this update.
  const updateResult = await sql`
    UPDATE participants
    SET checked_in_at = now(), checked_in_device = ${device}, checked_in_staff = ${staff}
    WHERE qr_value = ${qrValue} AND checked_in_at IS NULL
    RETURNING qr_value, name, company, raw_data, checked_in_at, checked_in_device, checked_in_staff;
  `;

  if (updateResult.rows.length > 0) {
    return NextResponse.json({ status: 'success', participant: scanView(updateResult.rows[0], await getSettings()) });
  }

  // 0 rows updated - distinguish "already checked in" from "not found".
  const existing = await sql`
    SELECT qr_value, name, company, raw_data, checked_in_at, checked_in_device, checked_in_staff FROM participants WHERE qr_value = ${qrValue} LIMIT 1;
  `;

  if (existing.rows.length > 0) {
    return NextResponse.json({ status: 'duplicate', participant: scanView(existing.rows[0], await getSettings()) });
  }

  return NextResponse.json({ status: 'not_found' });
}

export const POST = withJsonErrors(handlePOST);
