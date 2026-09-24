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
 * One A4 receipt per claim. "Simpan PDF" uses the browser's print dialog (Save as PDF),
 * so no PDF library is needed.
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
          <h1 className="topbar-title">Tanda terima e-voucher</h1>
          <p className="topbar-sub">{claims.length} halaman · pilih &quot;Save as PDF&quot; di dialog cetak</p>
        </div>
        {claims.length > 0 && <PrintButton />}
      </div>

      {claims.length === 0 && <p className="no-print" style={{ padding: 16 }}>Belum ada klaim voucher.</p>}

      {claims.map((c, i) => {
        const d = details(c.raw_data);
        const rows: [string, string | null][] = [
          ['Nama', c.name],
          ['Perusahaan', c.company],
          ['Jabatan', d.jabatan],
          ['Posisi / Divisi', d.posisi],
          [track, c.constraint_value],
          ['ID Registrasi · Email', [c.qr_value, d.email].filter(Boolean).join(' · ')],
          ['No. WhatsApp', d.whatsapp],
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
                  <h2 className="receipt-title">TANDA TERIMA E-VOUCHER</h2>
                  <p className="receipt-sub">{EVENT.name} 2026 · {EVENT.dateLabel}</p>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <p className="receipt-sub">No. klaim</p>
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

              <div className="receipt-code">
                <p className="receipt-sub" style={{ fontWeight: 600 }}>Kode e-voucher</p>
                <p className="receipt-mono" style={{ fontSize: 30, letterSpacing: '0.1em' }}>{c.voucher_code}</p>
              </div>

              <p style={{ margin: 0, fontSize: 15, lineHeight: 1.6 }}>
                Saya yang bertanda tangan di bawah ini menyatakan telah menerima e-voucher dengan kode di atas
                sebagai apresiasi keikutsertaan dalam {EVENT.name} 2026.
              </p>

              <div className="receipt-signs">
                <div>
                  <p className="receipt-sub">Penerima</p>
                  <img className="receipt-sig" src={c.signature} alt={`Tanda tangan ${c.name ?? 'penerima'}`} />
                  <p className="receipt-signer">{c.name}</p>
                </div>
                <div>
                  <p className="receipt-sub">Dicatat oleh</p>
                  <p className="receipt-sig receipt-when">{wibLong(c.claimed_at)} WIB</p>
                  <p className="receipt-signer">{c.staff_name || '—'}</p>
                </div>
              </div>

              <footer className="receipt-foot">
                <span>Dibuat otomatis oleh sistem klaim e-voucher {EVENT.name} 2026</span>
                <span>Halaman {i + 1} dari {claims.length}</span>
              </footer>
            </div>
          </article>
        );
      })}
    </main>
  );
}
