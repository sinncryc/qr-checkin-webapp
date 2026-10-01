import { NextResponse } from 'next/server';
import { sql } from '@vercel/postgres';
import * as XLSX from 'xlsx';
import { isAdmin } from '@/lib/auth';
import { getEventConfig } from '@/lib/db';
import { claimNo, details, ensureVoucherSchema, listClaims, wibStamp } from '@/lib/voucher';

export const dynamic = 'force-dynamic';

/** Excel recap: every check-out, who hasn't checked out yet, and a per-track summary. */
export async function GET() {
  if (!isAdmin()) return new NextResponse('Unauthorized', { status: 401 });

  await ensureVoucherSchema();
  const track = (await getEventConfig())?.constraint_label || 'Track';
  const claims = await listClaims();

  const rekap = [
    ['No', 'No. Dokumen', 'Waktu Check-out (WIB)', 'ID Registrasi', 'Nama Peserta', 'No. WhatsApp', 'Perusahaan',
      'Jabatan', 'Posisi / Divisi', track, 'Petugas Verifikasi'],
    ...claims.map((c, i) => {
      const d = details(c.raw_data);
      return [i + 1, claimNo(c.claim_id), wibStamp(c.claimed_at), c.qr_value, c.name, d.whatsapp, c.company,
        d.jabatan, d.posisi, c.constraint_value, c.staff_name];
    }),
  ];

  const { rows: pending } = await sql`
    SELECT p.qr_value, p.name, p.company, p.constraint_value, p.raw_data, p.checked_in_at
    FROM participants p
    WHERE NOT EXISTS (SELECT 1 FROM voucher_claims c WHERE c.participant_id = p.id)
    ORDER BY p.constraint_value, p.name;
  `;
  const belum = [
    ['ID Registrasi', 'Nama Peserta', 'No. WhatsApp', 'Perusahaan', track, 'Status Check-in'],
    ...pending.map((p) => [p.qr_value, p.name, details(p.raw_data).whatsapp, p.company, p.constraint_value,
      p.checked_in_at ? 'Hadir' : 'Tidak Tercatat']),
  ];

  const { rows: perTrack } = await sql<{ label: string | null; total: string; claimed: string }>`
    SELECT p.constraint_value AS label, count(*) AS total, count(c.id) AS claimed
    FROM participants p LEFT JOIN voucher_claims c ON c.participant_id = p.id
    GROUP BY p.constraint_value ORDER BY p.constraint_value;
  `;
  const ringkasan = [
    [track, 'Peserta Terdaftar', 'Sudah Check-out', 'Belum Check-out'],
    ...perTrack.map((t) => [t.label || '(tanpa label)', Number(t.total), Number(t.claimed), Number(t.total) - Number(t.claimed)]),
  ];

  const wb = XLSX.utils.book_new();
  const sheet = (rows: unknown[][], widths: number[]) => {
    const ws = XLSX.utils.aoa_to_sheet(rows);
    ws['!cols'] = widths.map((wch) => ({ wch }));
    return ws;
  };
  XLSX.utils.book_append_sheet(wb, sheet(rekap, [5, 12, 20, 14, 26, 16, 30, 18, 24, 10, 20]), 'Rekap Check-out');
  XLSX.utils.book_append_sheet(wb, sheet(belum, [14, 26, 16, 30, 10, 16]), 'Belum Check-out');
  XLSX.utils.book_append_sheet(wb, sheet(ringkasan, [16, 16, 16, 16]), 'Ringkasan per Track');

  const file = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
  const stamp = wibStamp(new Date()).slice(0, 10);

  return new NextResponse(new Uint8Array(file), {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="rekap-check-out-${stamp}.xlsx"`,
      'Cache-Control': 'no-store',
    },
  });
}
