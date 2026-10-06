import { NextResponse } from 'next/server';
import { sql } from '@vercel/postgres';
import * as XLSX from 'xlsx';
import { isAdmin } from '@/lib/auth';
import { getEventConfig } from '@/lib/db';
import { buildCheckinWorkbook, ExportRow } from '@/lib/export';
import { ensureVoucherSchema } from '@/lib/voucher';

export const dynamic = 'force-dynamic';

/** Excel export: original participant columns (import order) + check-in and check-out results. */
export async function GET() {
  if (!isAdmin()) return new NextResponse('Unauthorized', { status: 401 });

  await ensureVoucherSchema();
  const config = await getEventConfig();

  const { rows } = await sql<ExportRow>`
    SELECT p.raw_data, p.checked_in_at, p.checked_in_device, p.checked_in_staff,
           c.claimed_at AS checked_out_at, c.staff_name AS checkout_staff, c.device AS checkout_device
    FROM participants p
    LEFT JOIN voucher_claims c ON c.participant_id = p.id
    ORDER BY p.id;
  `;

  const file = XLSX.write(buildCheckinWorkbook(config?.columns ?? null, rows), { type: 'buffer', bookType: 'xlsx' }) as Buffer;
  const stamp = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);

  return new NextResponse(new Uint8Array(file), {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="checkin-${stamp}.xlsx"`,
      'Cache-Control': 'no-store',
    },
  });
}
