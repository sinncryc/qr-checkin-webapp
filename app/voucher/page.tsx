'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { IconAlert, IconArrowLeft, IconCameraOff, IconCheck, IconScan, IconUser, IconX } from '../components/Icons';

type Participant = { qr_value: string; name: string | null; company: string | null; track: string | null };
type Checkout = { no: string; staff: string | null; at: string };
type Match = Participant;

type Result =
  | { kind: 'success' | 'already'; p: Participant; c: Checkout }
  | { kind: 'not_found'; query: string }
  | { kind: 'error' };

const STAFF_KEY = 'kmfest-staff-name';
const time = (iso: string) =>
  new Date(iso).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' });

function vibrate(pattern: number | number[]) {
  try { navigator.vibrate?.(pattern); } catch { /* not supported */ }
}

export default function CheckoutPage() {
  const [result, setResult] = useState<Result | null>(null);
  const [staff, setStaff] = useState('');
  const [askStaff, setAskStaff] = useState(false);
  const [camera, setCamera] = useState<'starting' | 'live' | 'denied'>('starting');
  const [retryKey, setRetryKey] = useState(0);
  const [loading, setLoading] = useState(false);
  const [matches, setMatches] = useState<Match[]>([]);
  const [search, setSearch] = useState('');
  const [stats, setStats] = useState<{ claimed: number; total: number } | null>(null);

  const scannerRef = useRef<any>(null);
  const busyRef = useRef(false);
  const staffRef = useRef('');
  staffRef.current = staff;

  useEffect(() => {
    let saved = '';
    try { saved = localStorage.getItem(STAFF_KEY) || ''; } catch { /* private mode */ }
    setStaff(saved);
    if (!saved) setAskStaff(true);
  }, []);

  const loadStats = useCallback(async () => {
    try {
      const res = await fetch('/api/voucher', { cache: 'no-store' });
      if (res.ok) setStats(await res.json());
    } catch { /* counter is optional */ }
  }, []);
  useEffect(() => { loadStats(); }, [loadStats]);

  // The result stays until the officer clicks, same as the check-in scanner.
  const next = useCallback(() => {
    setResult(null);
    setMatches([]);
    busyRef.current = false;
    try { scannerRef.current?.resume(); } catch { /* not paused */ }
    loadStats();
  }, [loadStats]);

  const checkout = useCallback(async (raw: string) => {
    const query = raw.trim();
    if (!query || busyRef.current) return;
    busyRef.current = true;
    try { scannerRef.current?.pause(true); } catch { /* not running */ }
    setLoading(true);
    setMatches([]);
    try {
      const res = await fetch('/api/voucher/claim', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query, staff: staffRef.current }),
      });
      const data = await res.json();
      if (!res.ok || data.status === 'error') throw new Error();
      if (data.status === 'matches') {
        // Still on the scan screen: let the camera read the next code.
        setMatches(data.matches);
        busyRef.current = false;
        try { scannerRef.current?.resume(); } catch { /* not paused */ }
        return;
      }
      setSearch('');
      if (data.status === 'success') { vibrate(80); setResult({ kind: 'success', p: data.participant, c: data.checkout }); }
      else if (data.status === 'already') { vibrate([60, 60, 60]); setResult({ kind: 'already', p: data.participant, c: data.checkout }); }
      else { vibrate([60, 60, 60]); setResult({ kind: 'not_found', query }); }
    } catch {
      setResult({ kind: 'error' });
    } finally {
      setLoading(false);
    }
  }, []);

  // Camera: same setup as /scan. Runs once; pause/resume moves between screens.
  useEffect(() => {
    let cancelled = false;
    setCamera('starting');
    (async () => {
      try {
        const { Html5Qrcode, Html5QrcodeSupportedFormats } = await import('html5-qrcode');
        if (cancelled) return;
        const scanner = new Html5Qrcode('reader', {
          verbose: false,
          formatsToSupport: [Html5QrcodeSupportedFormats.QR_CODE],
          useBarCodeDetectorIfSupported: true,
          experimentalFeatures: { useBarCodeDetectorIfSupported: true },
        } as any);
        scannerRef.current = scanner;
        await scanner.start(
          { facingMode: 'environment' },
          { fps: 10, videoConstraints: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } } },
          (text: string) => checkout(text),
          () => { /* misses while aiming are normal */ },
        );
        if (!cancelled) setCamera('live');
      } catch {
        if (!cancelled) setCamera('denied');
      }
    })();
    return () => {
      cancelled = true;
      const s = scannerRef.current;
      scannerRef.current = null;
      if (s) s.stop().then(() => s.clear()).catch(() => {});
    };
  }, [retryKey, checkout]);

  function saveStaff(name: string) {
    const clean = name.trim().slice(0, 60);
    if (!clean) return;
    try { localStorage.setItem(STAFF_KEY, clean); } catch { /* private mode */ }
    setStaff(clean);
    setAskStaff(false);
  }

  return (
    <main className="v-app">
      <header className="v-top">
        <Link href="/" className="icon-btn v-back" aria-label="Kembali ke beranda"><IconArrowLeft size={20} /></Link>
        <img className="v-logo" src="/brand/web/logo-70.png" alt="70 Tahun Astra" />
        <span className="v-divider" aria-hidden="true" />
        <img className="v-lockup" src="/brand/web/title-lockup.png" alt="Astra KM Fest 2026, Knowledge in Motion" />
        <span className="v-spacer" />
        <button type="button" className="v-chip v-glass" onClick={() => setAskStaff(true)} aria-label={`Petugas: ${staff || 'belum diisi'}. Ubah nama petugas`}>
          <IconUser size={16} /> {staff ? `Petugas: ${staff}` : 'Isi nama petugas'}
        </button>
      </header>

      {/* Scan screen stays mounted (hidden) so the camera keeps its stream between participants. */}
      <section className="v-body" hidden={!!result}>
        <div className="v-cam v-glass">
          <div id="reader" />
          {camera !== 'denied' ? (
            <>
              <div className="viewfinder v-viewfinder" aria-hidden="true">
                <i /><i /><i /><i />
                {camera === 'live' && !loading && <div className="scanline" />}
              </div>
              <p className="v-cam-caption" aria-live="polite">
                {loading ? 'Memproses data…' : camera === 'live' ? 'Arahkan QR Code peserta ke dalam bingkai' : 'Mengaktifkan kamera…'}
              </p>
            </>
          ) : (
            <div className="v-cam-error" role="alert">
              <IconCameraOff size={40} />
              <p style={{ fontSize: 18, fontWeight: 700 }}>Kamera tidak dapat diakses</p>
              <p style={{ fontSize: 14, opacity: 0.85, maxWidth: 340 }}>
                Izinkan akses kamera pada browser, atau gunakan input manual di samping.
              </p>
              <button type="button" className="v-btn v-btn-cyan" onClick={() => setRetryKey((k) => k + 1)}>Coba Lagi</button>
            </div>
          )}
        </div>

        <div className="v-side">
          <div>
            <p className="v-kicker">SESI PENUTUPAN</p>
            <h1 className="v-title">Check-out Peserta</h1>
            <p className="v-lead">
              Pindai QR Code peserta atau masukkan ID registrasi secara manual. Status check-out akan
              ditampilkan secara otomatis.
            </p>
          </div>

          <form className="v-card v-glass" onSubmit={(e) => { e.preventDefault(); checkout(search); }}>
            <label htmlFor="cari" className="v-card-label">Input Manual</label>
            <div className="v-search">
              <input id="cari" type="search" value={search} onChange={(e) => setSearch(e.target.value)}
                placeholder="ID registrasi atau nama peserta" autoComplete="off" autoCapitalize="characters" spellCheck={false} />
              <button type="submit" disabled={!search.trim() || loading}>Proses</button>
            </div>
            {matches.length > 0 && (
              <>
                <p className="v-muted">Pilih nama peserta untuk memproses check-out:</p>
                <ul className="v-matches" aria-label="Hasil pencarian">
                  {matches.map((m) => (
                    <li key={m.qr_value}>
                      <button type="button" className="v-match" onClick={() => checkout(m.qr_value)}>
                        <span><b>{m.name || 'Tanpa nama'}</b><br /><small>{m.company || '—'}</small></span>
                        <small className="tnum">{m.qr_value}{m.track ? ` · ${m.track}` : ''}</small>
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </form>

          <div className="v-card v-glass">
            <div className="v-count">
              <span className="v-card-label">Peserta Check-out</span>
              <span className="v-muted"><strong className="tnum">{stats?.claimed ?? '–'}</strong> / <span className="tnum">{stats?.total ?? '–'}</span> peserta</span>
            </div>
            <div className="v-progress" aria-hidden="true">
              <div style={{ width: stats?.total ? `${Math.round((stats.claimed / stats.total) * 100)}%` : 0 }} />
            </div>
          </div>

          <p className="v-note"><IconAlert size={18} /> Setiap peserta hanya dapat melakukan check-out satu kali.</p>
        </div>
      </section>

      {result && <ResultView r={result} onNext={next} />}

      {askStaff && <StaffDialog initial={staff} onSave={saveStaff} onCancel={staff ? () => setAskStaff(false) : undefined} />}
    </main>
  );
}

function ResultView({ r, onNext }: { r: Result; onNext: () => void }) {
  const tone = r.kind === 'success' ? '' : r.kind === 'already' ? 'warn' : 'danger';
  const title =
    r.kind === 'success' ? 'Check-out Berhasil' :
    r.kind === 'already' ? 'Peserta Sudah Melakukan Check-out' : 'Check-out Gagal';
  const note =
    r.kind === 'success' ? 'Data check-out telah tercatat. Pastikan identitas peserta sesuai dengan data di bawah ini.' :
    r.kind === 'already' ? `Check-out sebelumnya tercatat pukul ${time(r.c.at)} WIB${r.c.staff ? ` oleh ${r.c.staff}` : ''}. Data tidak dicatat ulang.` :
    r.kind === 'not_found' ? `ID registrasi "${r.query}" tidak ditemukan dalam data peserta. Pastikan QR Code berasal dari email registrasi resmi, atau hubungi Leader untuk verifikasi lebih lanjut.` :
    'Sistem tidak dapat terhubung ke server. Periksa koneksi internet, kemudian ulangi proses check-out.';

  return (
    <section className="v-center">
      <div className={`v-result v-glass${tone ? ` is-${tone}` : ''}`} role={tone ? 'alert' : 'status'}>
        <div className={`v-result-icon ${tone}`}>
          {r.kind === 'success' ? <IconCheck size={52} strokeWidth={3} /> : r.kind === 'already' ? <IconAlert size={44} /> : <IconX size={48} strokeWidth={3} />}
        </div>
        <div>
          <h1>{title}</h1>
          <p className="v-result-note">{note}</p>
        </div>
        {(r.kind === 'success' || r.kind === 'already') && (
          <dl className="v-fields v-result-fields">
            <div className="v-field wide"><dt>Nama Peserta</dt><dd>{r.p.name || '—'}</dd></div>
            <div className="v-field wide"><dt>Perusahaan</dt><dd>{r.p.company || '—'}</dd></div>
            <div className="v-field"><dt>Track</dt><dd>{r.p.track || '—'}</dd></div>
            <div className="v-field"><dt>ID Registrasi</dt><dd className="v-mono">{r.p.qr_value}</dd></div>
          </dl>
        )}
        {r.kind === 'success' && <p className="v-muted tnum">Tercatat pukul {time(r.c.at)} WIB · No. {r.c.no}</p>}
        <button type="button" className={`v-btn ${r.kind === 'success' ? 'v-btn-gold' : 'v-btn-cyan'}`} style={{ width: '100%' }} onClick={onNext} autoFocus>
          <IconScan size={20} /> Lanjutkan ke Peserta Berikutnya
        </button>
      </div>
    </section>
  );
}

function StaffDialog({ initial, onSave, onCancel }: { initial: string; onSave: (n: string) => void; onCancel?: () => void }) {
  const [name, setName] = useState(initial);
  return (
    <div className="v-overlay">
      <form className="v-dialog" role="dialog" aria-modal="true" aria-labelledby="staff-title"
        onSubmit={(e) => { e.preventDefault(); onSave(name); }}>
        <h2 id="staff-title" style={{ fontSize: 20, fontWeight: 800 }}>Nama Petugas</h2>
        <p className="v-muted" style={{ fontSize: 14 }}>
          Nama petugas dicatat pada setiap data check-out dan bukti check-out. Tersimpan di perangkat ini.
        </p>
        <label htmlFor="staff" className="sr-only">Nama petugas</label>
        <input id="staff" className="input" value={name} onChange={(e) => setName(e.target.value)} autoFocus
          autoComplete="name" maxLength={60} placeholder="Nama lengkap" />
        <div className="v-actions">
          {onCancel && <button type="button" className="v-btn v-glass" onClick={onCancel}>Batal</button>}
          <button type="submit" className="v-btn v-btn-gold" disabled={!name.trim()}>Simpan</button>
        </div>
      </form>
    </div>
  );
}
