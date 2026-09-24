import { NextRequest, NextResponse } from 'next/server';
import { sql } from '@vercel/postgres';
import { withJsonErrors } from '@/lib/api';
import { claimNo, details, ensureVoucherSchema } from '@/lib/voucher';

export const dynamic = 'force-dynamic';

/** Claimed / total counter for the tablet's scan screen. */
async function handleGET() {
  await ensureVoucherSchema();
  const { rows } = await sql<{ total: string; claimed: string }>`
    SELECT (SELECT count(*) FROM participants) AS total,
           (SELECT count(*) FROM voucher_claims) AS claimed;
  `;
  return NextResponse.json({ total: Number(rows[0]?.total ?? 0), claimed: Number(rows[0]?.claimed ?? 0) });
}

/**
 * Look a participant up by QR code, or by name when the QR won't scan.
 * Returns only what the tablet shows; WhatsApp/email stay server-side (exports only).
 */
async function handlePOST(req: NextRequest) {
  await ensureVoucherSchema();

  let query = '';
  try {
    query = String((await req.json())?.query ?? '').trim();
  } catch {
    return NextResponse.json({ status: 'error', message: 'Invalid JSON body' }, { status: 400 });
  }
  if (!query) return NextResponse.json({ status: 'error', message: 'query is required' }, { status: 400 });

  const { rows } = await sql`
    SELECT p.id, p.qr_value, p.name, p.company, p.constraint_value, p.raw_data, p.checked_in_at,
           c.id AS claim_id, c.voucher_code, c.staff_name, c.claimed_at
    FROM participants p
    LEFT JOIN voucher_claims c ON c.participant_id = p.id
    WHERE p.qr_value = ${query.toUpperCase()}
    LIMIT 1;
  `;

  const r = rows[0];
  if (r) {
    const { jabatan, posisi } = details(r.raw_data);
    const participant = {
      id: r.id, qr_value: r.qr_value, name: r.name, company: r.company, track: r.constraint_value,
      jabatan, posisi, checked_in_at: r.checked_in_at,
    };
    if (r.claim_id) {
      return NextResponse.json({
        status: 'claimed',
        participant,
        claim: { no: claimNo(r.claim_id), code: r.voucher_code, staff: r.staff_name, claimed_at: r.claimed_at },
      });
    }
    return NextResponse.json({ status: 'ok', participant });
  }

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

  return NextResponse.json({ status: 'not_found' });
}

export const GET = withJsonErrors(handleGET);
export const POST = withJsonErrors(handlePOST);
