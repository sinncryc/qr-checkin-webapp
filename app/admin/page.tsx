import Link from 'next/link';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { sql } from '@vercel/postgres';
import { ADMIN_COOKIE, adminToken, isAdmin, verifyPassword } from '@/lib/auth';
import { ensureSchema, getEventConfig } from '@/lib/db';
import { EVENT } from '@/lib/event';
import { ensureVoucherSchema } from '@/lib/voucher';
import { IconAlert, IconArrowLeft, IconCheck, IconFile, IconLock, IconTicket, IconUpload } from '../components/Icons';

export const dynamic = 'force-dynamic';

const HALF_DAY = 60 * 60 * 12;

async function login(formData: FormData) {
  'use server';
  if (!verifyPassword(String(formData.get('password') ?? ''))) redirect('/admin?e=1');
  cookies().set(ADMIN_COOKIE, adminToken(), {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: HALF_DAY,
    path: '/',
  });
  redirect('/admin');
}

async function logout() {
  'use server';
  cookies().delete(ADMIN_COOKIE);
  redirect('/');
}

async function saveThreshold(formData: FormData) {
  'use server';
  if (!isAdmin()) redirect('/admin');
  const pct = Math.min(100, Math.max(1, Math.round(Number(formData.get('threshold')) || 70)));
  await ensureSchema();
  // Import creates the config row; this runs before the first import too, hence the fallback insert.
  const { rowCount } = await sql`
    UPDATE event_config SET open_gate_threshold_pct = ${pct}, updated_at = now()
    WHERE id = (SELECT id FROM event_config ORDER BY id DESC LIMIT 1);
  `;
  if (!rowCount) await sql`INSERT INTO event_config (open_gate_threshold_pct) VALUES (${pct});`;
  redirect('/admin?saved=1');
}

async function resetParticipants(formData: FormData) {
  'use server';
  if (!isAdmin()) redirect('/admin');
  // Typed confirmation instead of a JS confirm(): works without client JS, hard to hit by accident.
  if (String(formData.get('confirm') ?? '').trim().toUpperCase() !== 'HAPUS') redirect('/admin?reset=bad');
  await ensureVoucherSchema();
  await sql`TRUNCATE TABLE participants, voucher_claims;`;
  redirect('/admin?reset=1');
}

export default async function AdminPage({
  searchParams,
}: {
  searchParams: { e?: string; saved?: string; reset?: string };
}) {
  const authed = isAdmin();
  const configured = Boolean(process.env.ADMIN_PASSWORD);

  return (
    <main className="page">
      <header className="topbar">
        <Link href="/" className="icon-btn" aria-label="Kembali ke beranda">
          <IconArrowLeft size={20} />
        </Link>
        <div className="topbar-text">
          <h1 className="topbar-title">Admin</h1>
          <p className="topbar-sub">{EVENT.name}</p>
        </div>
        {authed && (
          <span className="pill pill-success">
            <span className="dot" /> Masuk
          </span>
        )}
      </header>

      {!authed ? (
        <LoginCard configured={configured} failed={searchParams.e === '1'} />
      ) : (
        <>
          <p className="eyebrow">Konfigurasi event</p>
          <ImportCard />
          <ThresholdCard saved={searchParams.saved === '1'} />
          <ExportCard />
          <VoucherCard />
          <ResetCard state={searchParams.reset} />
          <div style={{ flex: 1 }} />
          <form action={logout}>
            <button type="submit" className="btn btn-ghost">Keluar</button>
          </form>
        </>
      )}
    </main>
  );
}

function LoginCard({ configured, failed }: { configured: boolean; failed: boolean }) {
  return (
    <section className="card">
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 16 }}>
        <span className="role-icon" aria-hidden="true"><IconLock size={24} /></span>
        <div>
          <p className="card-title">Masuk sebagai admin</p>
          <p className="card-sub">Untuk setup data peserta, threshold Open Gate & export hasil check-in</p>
        </div>
      </div>

      {!configured ? (
        <div className="alert alert-danger" role="alert">
          <IconAlert size={18} />
          <span>
            <code>ADMIN_PASSWORD</code> belum diset. Tambahkan di <code>.env.local</code> (lokal)
            atau Environment Variables di Vercel (production), lalu restart / redeploy.
          </span>
        </div>
      ) : (
        <form action={login} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {failed && (
            <div className="alert alert-danger" role="alert">
              <IconAlert size={18} /> <span>Password salah.</span>
            </div>
          )}
          <div className="field">
            <label className="field-label" htmlFor="password">Password admin</label>
            <input
              id="password"
              name="password"
              type="password"
              className="input"
              autoComplete="current-password"
              required
            />
          </div>
          <button type="submit" className="btn btn-primary">Masuk</button>
        </form>
      )}
    </section>
  );
}

function ImportCard() {
  return (
    <section className="card">
      <p className="card-title">Setup data peserta</p>
      <p className="card-sub" style={{ marginBottom: 16 }}>
        Upload hasil ekspor Microsoft List (.xlsx/.csv), cocokkan kolom, lalu import. Import
        mengganti seluruh data peserta dan mereset status check-in yang sudah ada.
      </p>
      <Link href="/upload" className="btn btn-primary">
        <IconUpload size={20} /> Buka Setup Peserta
      </Link>
    </section>
  );
}

function ResetCard({ state }: { state?: string }) {
  return (
    <section className="card">
      <p className="card-title">Kosongkan data peserta</p>
      <p className="card-sub" style={{ marginBottom: 16 }}>
        Menghapus <b>semua</b> peserta, status check-in, dan data check-out. Threshold & label Track tetap. Download Excel
        dulu sebagai cadangan.
      </p>
      {state === '1' && (
        <div className="alert alert-success" role="status" style={{ marginBottom: 12 }}>
          <IconCheck size={18} /> <span>Semua data peserta sudah dikosongkan.</span>
        </div>
      )}
      {state === 'bad' && (
        <div className="alert alert-danger" role="alert" style={{ marginBottom: 12 }}>
          <IconAlert size={18} /> <span>Ketik HAPUS untuk konfirmasi.</span>
        </div>
      )}
      <form action={resetParticipants} className="field">
        <label className="field-label" htmlFor="confirm">Ketik HAPUS untuk konfirmasi</label>
        <div style={{ display: 'flex', gap: 10 }}>
          <input id="confirm" name="confirm" className="input" autoComplete="off" required style={{ flex: 1 }} />
          <button type="submit" className="btn btn-danger" style={{ width: 'auto', minHeight: 48 }}>
            Kosongkan
          </button>
        </div>
      </form>
    </section>
  );
}

async function ThresholdCard({ saved }: { saved: boolean }) {
  const config = await getEventConfig();
  const current = config?.open_gate_threshold_pct ?? 70;
  const label = config?.constraint_label || 'Track';

  return (
    <section className="card">
      <p className="card-title">Threshold Open Gate</p>
      <p className="card-sub" style={{ marginBottom: 16 }}>
        Dashboard merekomendasikan &quot;Sudah Bisa Open Gate&quot; saat semua {label} mencapai
        persentase check-in ini.
      </p>

      {saved && (
        <div className="alert alert-success" role="status" style={{ marginBottom: 12 }}>
          <IconCheck size={18} /> <span>Threshold tersimpan.</span>
        </div>
      )}

      <form action={saveThreshold} className="field">
        <label className="field-label" htmlFor="threshold">Persentase minimum</label>
        <div style={{ display: 'flex', gap: 10 }}>
          <input
            id="threshold"
            name="threshold"
            type="number"
            className="input tnum"
            min={1}
            max={100}
            step={1}
            defaultValue={current}
            required
            style={{ flex: 1 }}
          />
          <button type="submit" className="btn btn-primary" style={{ width: 'auto', minHeight: 48 }}>
            Simpan
          </button>
        </div>
        <span className="field-hint">1–100%. Default 70%.</span>
      </form>
    </section>
  );
}

async function ExportCard() {
  await ensureSchema();
  const { rows } = await sql<{ total: string; hadir: string }>`
    SELECT count(*) AS total, count(*) FILTER (WHERE checked_in_at IS NOT NULL) AS hadir
    FROM participants;
  `;
  const total = Number(rows[0]?.total ?? 0);
  const hadir = Number(rows[0]?.hadir ?? 0);

  return (
    <section className="card">
      <p className="card-title">Export hasil check-in</p>
      <p className="card-sub" style={{ marginBottom: 16 }}>
        File Excel dengan kolom asli data peserta, ditambah status check-in dan check-out (waktu, petugas, perangkat).
      </p>

      <p style={{ fontSize: 14, marginBottom: 16 }}>
        <strong className="tnum">{hadir}</strong> dari <strong className="tnum">{total}</strong> peserta
        sudah check-in.
      </p>

      {total === 0 ? (
        <div className="alert alert-info">
          <IconAlert size={18} />
          <span>Belum ada data peserta. Import dulu lewat halaman Setup.</span>
        </div>
      ) : (
        <a href="/api/admin/export" className="btn btn-primary" download>
          <IconFile size={20} /> Download Excel
        </a>
      )}
    </section>
  );
}

async function VoucherCard() {
  await ensureVoucherSchema();
  const { rows } = await sql<{ total: string; claimed: string }>`
    SELECT (SELECT count(*) FROM participants) AS total, (SELECT count(*) FROM voucher_claims) AS claimed;
  `;
  const total = Number(rows[0]?.total ?? 0);
  const claimed = Number(rows[0]?.claimed ?? 0);

  return (
    <section className="card">
      <p className="card-title">Check-out peserta</p>
      <p className="card-sub" style={{ marginBottom: 16 }}>
        Rekap Excel (sudah check-out, belum check-out, ringkasan per Track) dan bukti check-out PDF,
        satu halaman A4 per peserta.
      </p>
      <p style={{ fontSize: 14, marginBottom: 16 }}>
        <strong className="tnum">{claimed}</strong> dari <strong className="tnum">{total}</strong> peserta
        telah melakukan check-out.
      </p>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <a href="/api/admin/voucher" className="btn btn-primary" download>
          <IconFile size={20} /> Download Rekap Excel
        </a>
        <Link href="/admin/receipts" className="btn btn-ghost" style={{ color: 'var(--text)', borderColor: 'var(--border)', background: 'var(--surface-muted)' }}>
          <IconTicket size={20} /> Buka Bukti Check-out (PDF)
        </Link>
      </div>
    </section>
  );
}
