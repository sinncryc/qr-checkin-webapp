import { NextRequest, NextResponse } from 'next/server';
import { sql } from '@vercel/postgres';
import { withJsonErrors } from '@/lib/api';
import { claimNo, ensureVoucherSchema, normalizeCode } from '@/lib/voucher';

const MAX_SIGNATURE = 400_000; // chars of base64 PNG; a finger signature is ~20-60k

async function handlePOST(req: NextRequest) {
  await ensureVoucherSchema();

  let body: { participant_id?: unknown; voucher_code?: unknown; signature?: unknown; staff?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ status: 'error', message: 'Invalid JSON body' }, { status: 400 });
  }

  const participantId = Number(body.participant_id);
  const code = normalizeCode(body.voucher_code);
  const signature = String(body.signature ?? '');
  const staff = String(body.staff ?? '').trim().slice(0, 60);

  const invalid =
    !Number.isInteger(participantId) ? 'participant_id tidak valid' :
    code.replace(/-/g, '').length < 4 || code.length > 40 ? 'Kode voucher tidak valid' :
    !signature.startsWith('data:image/png;base64,') || signature.length > MAX_SIGNATURE ? 'Tanda tangan tidak valid' :
    !staff ? 'Nama panitia wajib diisi' : null;
  if (invalid) return NextResponse.json({ status: 'error', message: invalid }, { status: 400 });

  // Both UNIQUE constraints are checked atomically; a losing request inserts nothing.
  const { rows } = await sql<{ id: number; claimed_at: string }>`
    INSERT INTO voucher_claims (participant_id, voucher_code, signature, staff_name)
    SELECT ${participantId}, ${code}, ${signature}, ${staff}
    WHERE EXISTS (SELECT 1 FROM participants WHERE id = ${participantId})
    ON CONFLICT DO NOTHING
    RETURNING id, claimed_at;
  `;

  if (rows[0]) {
    return NextResponse.json({
      status: 'success',
      claim: { no: claimNo(rows[0].id), code, staff, claimed_at: rows[0].claimed_at },
    });
  }

  // Nothing inserted: find out which rule stopped it.
  const { rows: mine } = await sql<{ id: number; voucher_code: string; staff_name: string | null; claimed_at: string }>`
    SELECT id, voucher_code, staff_name, claimed_at FROM voucher_claims WHERE participant_id = ${participantId};
  `;
  if (mine[0]) {
    const c = mine[0];
    return NextResponse.json({
      status: 'already_claimed',
      claim: { no: claimNo(c.id), code: c.voucher_code, staff: c.staff_name, claimed_at: c.claimed_at },
    });
  }

  const { rows: owner } = await sql<{ name: string | null }>`
    SELECT p.name FROM voucher_claims c LEFT JOIN participants p ON p.id = c.participant_id
    WHERE c.voucher_code = ${code};
  `;
  if (owner[0]) return NextResponse.json({ status: 'code_used', by: owner[0].name || 'peserta lain' });

  return NextResponse.json({ status: 'not_found' });
}

export const POST = withJsonErrors(handlePOST);
