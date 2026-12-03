import Link from 'next/link';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { sql } from '@vercel/postgres';
import { ADMIN_COOKIE, adminToken, isAdmin, verifyPassword } from '@/lib/auth';
import { ensureSchema, getSettings, Settings, updateConfig } from '@/lib/db';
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

async function saveSettings(formData: FormData) {
  'use server';
  if (!isAdmin()) redirect('/admin');
  const text = (key: string, max: number) => String(formData.get(key) ?? '').trim().slice(0, max);
  const pct = Math.min(100, Math.max(1, Math.round(Number(formData.get('threshold')) || 70)));
  await updateConfig(
    'event_name = $1, event_date = $2, gate_enabled = $3, open_gate_threshold_pct = $4, checkout_enabled = $5, extra_column = $6, extra_label = $7',
    [text('event_name', 80) || null, text('event_date', 60) || null, formData.get('gate_enabled') === 'on', pct,
      formData.get('checkout_enabled') === 'on', text('extra_column', 200), text('extra_label', 40) || null],
  );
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

/** Keeps every participant; only clears who checked in / out (e.g. after a rehearsal). */
async function resetStatus(formData: FormData) {
  'use server';
  if (!isAdmin()) redirect('/admin');
  if (String(formData.get('confirm') ?? '').trim().toUpperCase() !== 'RESET') redirect('/admin?status=bad');
  await ensureVoucherSchema();
  await sql`TRUNCATE TABLE voucher_claims;`;
  await sql`UPDATE participants SET checked_in_at = NULL, checked_in_device = NULL, checked_in_staff = NULL;`;
  redirect('/admin?status=1');
}

export default async function AdminPage({
  searchParams,
}: {
  searchParams: { e?: string; saved?: string; reset?: string; status?: string };
}) {
  const authed = isAdmin();
  const configured = Boolean(process.env.ADMIN_PASSWORD);
  const settings = await getSettings();

  return (
    <main className="page">
      <header className="topbar">
        <Link href="/" className="icon-btn" aria-label="Kembali ke beranda">
          <IconArrowLeft size={20} />
        </Link>
        <div className="topbar-text">
          <h1 className="topbar-title">Admin</h1>
          <p className="topbar-sub">{settings.eventName}</p>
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
          <p className="eyebrow">Konfigurasi acara</p>
          <SettingsCard s={settings} saved={searchParams.saved === '1'} />
          <ImportCard />
          <ExportCard />
          {settings.checkoutEnabled && <VoucherCard groupLabel={settings.groupLabel} />}
          <StatusResetCard state={searchParams.status} />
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
        Upload file Excel/CSV peserta (minimal kolom kode unik dan nama), cocokkan kolom, lalu import.
        Import ulang memperbarui data peserta; status check-in yang sudah ada tetap aman.
      </p>
      <Link href="/upload" className="btn btn-primary">
        <IconUpload size={20} /> Buka Setup Peserta
      </Link>
    </section>
  );
}

function StatusResetCard({ state }: { state?: string }) {
  return (
    <section className="card">
      <p className="card-title">Reset status check-in & check-out</p>
      <p className="card-sub" style={{ marginBottom: 16 }}>
        Data peserta <b>tetap ada</b>. Semua peserta kembali tercatat <b>belum check-in</b> dan <b>belum check-out</b>,
        misalnya setelah gladi bersih. Download Excel dulu bila hasil sebelumnya masih diperlukan.
      </p>
      {state === '1' && (
        <div className="alert alert-success" role="status" style={{ marginBottom: 12 }}>
          <IconCheck size={18} /> <span>Status check-in dan check-out sudah direset. Data peserta tetap.</span>
        </div>
      )}
      {state === 'bad' && (
        <div className="alert alert-danger" role="alert" style={{ marginBottom: 12 }}>
          <IconAlert size={18} /> <span>Ketik RESET untuk konfirmasi.</span>
        </div>
      )}
      <form action={resetStatus} className="field">
        <label className="field-label" htmlFor="confirm-status">Ketik RESET untuk konfirmasi</label>
        <div style={{ display: 'flex', gap: 10 }}>
          <input id="confirm-status" name="confirm" className="input" autoComplete="off" required style={{ flex: 1 }} />
          <button type="submit" className="btn btn-danger" style={{ width: 'auto', minHeight: 48 }}>
            Reset
          </button>
        </div>
      </form>
    </section>
  );
}

function ResetCard({ state }: { state?: string }) {
  return (
    <section className="card">
      <p className="card-title">Kosongkan data peserta</p>
      <p className="card-sub" style={{ marginBottom: 16 }}>
        Menghapus <b>semua</b> peserta, status check-in, dan data check-out. Pengaturan acara tetap. Download Excel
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

// Columns that usually hold contact data; showing them on the scanner puts them on staff phones.
const CONTACT = /mail|whats|^wa$|phone|telp|hp|ponsel/i;

function SettingsCard({ s, saved }: { s: Settings; saved: boolean }) {
  return (
    <section className="card">
      <p className="card-title">Pengaturan acara</p>
      <p className="card-sub" style={{ marginBottom: 16 }}>
        Berlaku untuk acara yang sedang aktif. Tidak ikut terhapus saat import ulang atau Kosongkan data.
      </p>

      {saved && (
        <div className="alert alert-success" role="status" style={{ marginBottom: 12 }}>
          <IconCheck size={18} /> <span>Pengaturan tersimpan.</span>
        </div>
      )}

      <form action={saveSettings} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div className="field">
          <label className="field-label" htmlFor="event_name">Nama acara</label>
          <input id="event_name" name="event_name" className="input" maxLength={80} defaultValue={s.eventName} required />
        </div>
        <div className="field">
          <label className="field-label" htmlFor="event_date">Tanggal acara</label>
          <input id="event_date" name="event_date" className="input" maxLength={60} defaultValue={s.eventDate} placeholder="mis. 7 Oktober 2026" />
        </div>

        <label className="check-row">
          <input type="checkbox" name="gate_enabled" defaultChecked={s.gateEnabled} />
          <span><b>Rekomendasi Open Gate</b><br />
            <small>Dashboard memberi tanda &quot;Sudah Bisa Open Gate&quot; saat {s.grouped ? `semua ${s.groupLabel}` : 'kehadiran'} mencapai target.</small></span>
        </label>
        <div className="field" style={{ marginTop: -6, paddingLeft: 32 }}>
          <label className="field-label" htmlFor="threshold">Target kehadiran (%)</label>
          <input id="threshold" name="threshold" type="number" className="input tnum" min={1} max={100} step={1} defaultValue={s.thresholdPct} />
        </div>

        <label className="check-row">
          <input type="checkbox" name="checkout_enabled" defaultChecked={s.checkoutEnabled} />
          <span><b>Check-out</b><br /><small>Tampilkan menu Check-out dan Dashboard Check-out di beranda.</small></span>
        </label>

        <div className="field">
          <label className="field-label" htmlFor="extra_column">Kolom ke-3 di hasil scan</label>
          <span className="field-hint">Nama dan perusahaan selalu tampil. Pilih satu kolom tambahan dari Excel.</span>
          <select id="extra_column" name="extra_column" className="select" defaultValue={s.extraColumn}>
            <option value="">Tidak ada</option>
            {s.columns.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          {s.columns.length === 0 && <span className="field-hint">Daftar kolom muncul setelah data peserta di-import.</span>}
        </div>
        <div className="field">
          <label className="field-label" htmlFor="extra_label">Nama tampilan kolom ke-3</label>
          <input id="extra_label" name="extra_label" className="input" maxLength={40} defaultValue={s.extraColumn ? s.extraLabel : ''} placeholder="mis. Track, Meja, Sesi" />
        </div>
        {CONTACT.test(s.extraColumn) && (
          <div className="alert alert-danger" role="alert">
            <IconAlert size={18} /> <span>Kolom ini berisi data kontak dan akan terlihat di HP semua panitia scanner.</span>
          </div>
        )}

        <button type="submit" className="btn btn-primary">Simpan pengaturan</button>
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

async function VoucherCard({ groupLabel }: { groupLabel: string }) {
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
        Rekap Excel (sudah check-out, belum check-out, ringkasan per {groupLabel}) dan bukti check-out PDF,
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
