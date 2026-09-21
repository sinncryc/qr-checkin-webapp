import { NextRequest, NextResponse } from 'next/server';
import { sql } from '@vercel/postgres';
import { withJsonErrors } from '@/lib/api';
import { isAdmin } from '@/lib/auth';

// Delete selected participants (the ones missing from the latest import that the admin ticked).
async function handlePOST(req: NextRequest) {
  if (!isAdmin()) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  let codes: unknown;
  try {
    ({ codes } = await req.json());
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }
  if (!Array.isArray(codes) || codes.length === 0 || !codes.every((c) => typeof c === 'string')) {
    return NextResponse.json({ error: 'codes harus array kode yang tidak kosong' }, { status: 400 });
  }

  // sql.query, not the sql`` tag: the tag's types reject array params.
  const { rowCount } = await sql.query('DELETE FROM participants WHERE qr_value = ANY($1::text[]);', [codes]);
  return NextResponse.json({ deleted: rowCount ?? 0 });
}

export const POST = withJsonErrors(handlePOST);
