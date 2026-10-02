import { NextResponse } from 'next/server';
import { sql } from '@vercel/postgres';
import { isAdmin } from '@/lib/auth';
import { ensureSchema, getEventConfig, Participant } from '@/lib/db';

export const dynamic = 'force-dynamic';

/** RFC 4180: wrap every field, double any inner quote. */
const cell = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;

const WIB = (iso: string) =>
  new Date(iso).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta', hour12: false });

export async function GET() {
  if (!isAdmin()) return new NextResponse('Unauthorized', { status: 401 });

  await ensureSchema();
  const config = await getEventConfig();

  const { rows } = await sql<Participant>`
    SELECT qr_value, name, company, constraint_value, checked_in_at, checked_in_device
    FROM participants
    ORDER BY checked_in_at DESC NULLS LAST, name;
  `;

  const header = [
    'UniqueCode', 'FullName', 'Company', config?.constraint_label || 'Track',
    'CheckInStatus', 'CheckInTime', 'CheckInOfficer',
  ];

  const body = rows.map((p) => [
    p.qr_value,
    p.name,
    p.company,
    p.constraint_value,
    p.checked_in_at ? 'Hadir' : 'Belum',
    p.checked_in_at ? WIB(p.checked_in_at) : '',
    p.checked_in_device,
  ]);

  // Leading BOM so Excel opens the UTF-8 names correctly instead of mojibake.
  const csv = '﻿' + [header, ...body].map((r) => r.map(cell).join(',')).join('\r\n');
  const stamp = new Date().toISOString().slice(0, 10);

  return new NextResponse(csv, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="checkin-${stamp}.csv"`,
      'Cache-Control': 'no-store',
    },
  });
}
