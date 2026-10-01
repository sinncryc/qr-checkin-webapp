import Link from 'next/link';
import { redirect } from 'next/navigation';
import { isAdmin } from '@/lib/auth';
import { getEventConfig } from '@/lib/db';
import { EVENT } from '@/lib/event';
import { claimNo, details, listClaims, wibLong } from '@/lib/voucher';
import { IconArrowLeft } from '../../components/Icons';
import PrintButton from './PrintButton';

export const dynamic = 'force-dynamic';

/**
 * One A4 check-out record per participant. "Simpan PDF" uses the browser's print dialog
 * (Save as PDF), so no PDF library is needed.
 */
export default async function ReceiptsPage() {
  if (!isAdmin()) redirect('/admin');

  const claims = await listClaims();
  const track = (await getEventConfig())?.constraint_label || 'Track';

  return (
    <main className="receipts">
      <div className="receipts-bar no-print">
        <Link href="/admin" className="icon-btn" aria-label="Kembali ke admin"><IconArrowLeft size={20} /></Link>
        <div style={{ flex: 1 }}>
          <h1 className="topbar-title">Bukti Check-out Peserta</h1>
          <p className="topbar-sub">{claims.length} halaman · pilih &quot;Save as PDF&quot; pada dialog cetak</p>
        </div>
        {claims.length > 0 && <PrintButton />}
      </div>

      {claims.length === 0 && <p className="no-print" style={{ padding: 16 }}>Belum ada data check-out.</p>}

      {claims.map((c, i) => {
        const d = details(c.raw_data);
        const rows: [string, string | null][] = [
          ['Nama Peserta', c.name],
          ['Perusahaan', c.company],
          ['Jabatan', d.jabatan],
          ['Posisi / Divisi', d.posisi],
          [track, c.constraint_value],
          ['ID Registrasi · Email', [c.qr_value, d.email].filter(Boolean).join(' · ')],
          ['No. WhatsApp', d.whatsapp],
          ['Waktu Check-out', `${wibLong(c.claimed_at)} WIB`],
          ['Petugas Verifikasi', c.staff_name],
        ];
        return (
          <article className="receipt" key={c.claim_id}>
            <header className="receipt-head">
              <img src="/brand/web/logo-70.png" alt="70 Tahun Astra" style={{ height: 56 }} />
              <span className="receipt-divider" />
              <img src="/brand/web/title-lockup.png" alt="Astra KM Fest 2026, Knowledge in Motion" style={{ height: 44 }} />
            </header>
            <div className="receipt-body">
              <div className="receipt-title-row">
                <div>
                  <h2 className="receipt-title">BUKTI CHECK-OUT PESERTA</h2>
                  <p className="receipt-sub">{EVENT.name} 2026 · {EVENT.dateLabel}</p>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <p className="receipt-sub">No. Dokumen</p>
                  <p className="receipt-mono" style={{ fontSize: 16 }}>{claimNo(c.claim_id)}</p>
                </div>
              </div>

              <table className="receipt-table">
                <tbody>
                  {rows.map(([k, v]) => (
                    <tr key={k}><th scope="row">{k}</th><td>{v || '—'}</td></tr>
                  ))}
                </tbody>
              </table>

              <p className="receipt-note">
                Dengan ini dinyatakan bahwa peserta sebagaimana tersebut di atas telah menyelesaikan rangkaian
                kegiatan {EVENT.name} 2026 dan telah melakukan check-out yang diverifikasi oleh petugas
                pada waktu yang tercantum.
              </p>

              <p className="receipt-stamp">
                Dokumen ini diterbitkan secara elektronik oleh sistem registrasi {EVENT.name} 2026 dan sah
                tanpa tanda tangan.
              </p>

              <footer className="receipt-foot">
                <span>Sistem Registrasi {EVENT.name} 2026</span>
                <span>Halaman {i + 1} dari {claims.length}</span>
              </footer>
            </div>
          </article>
        );
      })}
    </main>
  );
}
