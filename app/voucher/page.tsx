'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  IconAlert, IconArrowLeft, IconCameraOff, IconCheck, IconRotate, IconScan, IconUser,
} from '../components/Icons';

type VP = {
  id: number; qr_value: string; name: string | null; company: string | null; track: string | null;
  jabatan: string | null; posisi: string | null; checked_in_at: string | null;
};
type Claim = { no: string; code: string; staff: string | null; claimed_at: string };
type Match = { qr_value: string; name: string | null; company: string | null; track: string | null };

type View =
  | { kind: 'scan' }
  | { kind: 'verify'; p: VP }
  | { kind: 'success'; p: VP; claim: Claim }
  | { kind: 'claimed'; p: VP; claim: Claim };

const STAFF_KEY = 'kmfest-staff-name';
const time = (iso: string | null) =>
  iso ? new Date(iso).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' }) : '';

function vibrate(pattern: number | number[]) {
  try { navigator.vibrate?.(pattern); } catch { /* not supported */ }
}

export default function VoucherPage() {
  const [view, setView] = useState<View>({ kind: 'scan' });
  const [staff, setStaff] = useState('');
  const [askStaff, setAskStaff] = useState(false);
  const [camera, setCamera] = useState<'starting' | 'live' | 'denied'>('starting');
  const [retryKey, setRetryKey] = useState(0);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState('');
  const [matches, setMatches] = useState<Match[]>([]);
  const [search, setSearch] = useState('');
  const [stats, setStats] = useState<{ claimed: number; total: number } | null>(null);

  const scannerRef = useRef<any>(null);
  const busyRef = useRef(false);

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

  const backToScan = useCallback(() => {
    setView({ kind: 'scan' });
    setMatches([]);
    setNotice('');
    busyRef.current = false;
    try { scannerRef.current?.resume(); } catch { /* not paused */ }
    loadStats();
  }, [loadStats]);

  const lookup = useCallback(async (raw: string) => {
    const query = raw.trim();
    if (!query || busyRef.current) return;
    busyRef.current = true;
    try { scannerRef.current?.pause(true); } catch { /* not running */ }
    setLoading(true);
    setNotice('');
    setMatches([]);
    try {
      const res = await fetch('/api/voucher', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query }),
      });
      const data = await res.json();
      if (!res.ok || data.status === 'error') throw new Error();
      if (data.status === 'ok') { vibrate(60); setSearch(''); setView({ kind: 'verify', p: data.participant }); return; }
      if (data.status === 'claimed') { vibrate([60, 60, 60]); setSearch(''); setView({ kind: 'claimed', p: data.participant, claim: data.claim }); return; }
      if (data.status === 'matches') setMatches(data.matches);
      else { vibrate([60, 60, 60]); setNotice(`"${query}" tidak ada di data peserta.`); }
    } catch {
      setNotice('Gagal memeriksa. Cek koneksi internet, lalu coba lagi.');
    } finally {
      setLoading(false);
    }
    // Still on the scan screen: let the camera read the next code.
    busyRef.current = false;
    try { scannerRef.current?.resume(); } catch { /* not paused */ }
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
          (text: string) => lookup(text),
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
  }, [retryKey, lookup]);

  function saveStaff(name: string) {
    const clean = name.trim().slice(0, 60);
    if (!clean) return;
    try { localStorage.setItem(STAFF_KEY, clean); } catch { /* private mode */ }
    setStaff(clean);
    setAskStaff(false);
  }

  const step = view.kind === 'scan' ? 0 : view.kind === 'verify' ? 1 : view.kind === 'success' ? 2 : -1;

  return (
    <main className="v-app">
      <header className="v-top">
        <Link href="/" className="icon-btn v-back" aria-label="Kembali ke beranda"><IconArrowLeft size={20} /></Link>
        <img className="v-logo" src="/brand/web/logo-70.png" alt="70 Tahun Astra" />
        <span className="v-divider" aria-hidden="true" />
        <img className="v-lockup" src="/brand/web/title-lockup.png" alt="Astra KM Fest 2026, Knowledge in Motion" />
        <span className="v-spacer" />
        {step >= 0 && (
          <ol className="v-steps" aria-label="Langkah klaim">
            {['Scan QR', 'Verifikasi & Tanda Tangan', 'Selesai'].map((label, i) => (
              <li key={label} className={`v-step${i < step ? ' is-done' : ''}`} aria-current={i === step ? 'step' : undefined}>
                <span className="v-step-num">{i < step ? <IconCheck size={14} strokeWidth={3} /> : i + 1}</span>
                {label}
              </li>
            ))}
          </ol>
        )}
        <button type="button" className="v-chip v-glass" onClick={() => setAskStaff(true)} aria-label={`Panitia: ${staff || 'belum diisi'}. Ganti nama`}>
          <IconUser size={16} /> {staff || 'Isi nama panitia'}
        </button>
      </header>

      {/* Scan screen stays mounted (hidden) so the camera keeps its stream between claims. */}
      <section className="v-body" hidden={view.kind !== 'scan'}>
        <div className="v-cam v-glass">
          <div id="reader" />
          {camera !== 'denied' ? (
            <>
              <div className="viewfinder v-viewfinder" aria-hidden="true">
                <i /><i /><i /><i />
                {camera === 'live' && !loading && <div className="scanline" />}
              </div>
              <p className="v-cam-caption" aria-live="polite">
                {loading ? 'Memeriksa…' : camera === 'live' ? 'Arahkan QR dari email registrasi ke dalam bingkai' : 'Menyalakan kamera…'}
              </p>
            </>
          ) : (
            <div className="v-cam-error" role="alert">
              <IconCameraOff size={40} />
              <p style={{ fontSize: 18, fontWeight: 700 }}>Kamera tidak bisa diakses</p>
              <p style={{ fontSize: 14, opacity: 0.85, maxWidth: 340 }}>
                Izinkan akses kamera untuk halaman ini, atau cari peserta lewat nama di samping.
              </p>
              <button type="button" className="v-btn v-btn-cyan" onClick={() => setRetryKey((k) => k + 1)}>Coba lagi</button>
            </div>
          )}
        </div>

        <div className="v-side">
          <div>
            <p className="v-kicker">PENUTUPAN ACARA</p>
            <h1 className="v-title">Klaim E-Voucher</h1>
            <p className="v-lead">Scan QR peserta, cek datanya, isi kode voucher dari kartu, lalu peserta tanda tangan.</p>
          </div>

          <form className="v-card v-glass" onSubmit={(e) => { e.preventDefault(); lookup(search); }}>
            <label htmlFor="cari" className="v-card-label">QR tidak terbaca?</label>
            <div className="v-search">
              <input id="cari" type="search" value={search} onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari nama atau ID registrasi" autoComplete="off" />
              <button type="submit" disabled={!search.trim() || loading}>Cari</button>
            </div>
            {notice && <p className="v-status warn" role="alert">{notice}</p>}
            {matches.length > 0 && (
              <ul className="v-matches" aria-label="Hasil pencarian">
                {matches.map((m) => (
                  <li key={m.qr_value}>
                    <button type="button" className="v-match" onClick={() => lookup(m.qr_value)}>
                      <span><b>{m.name || 'Tanpa nama'}</b><br /><small>{m.company || '—'}</small></span>
                      <small className="tnum">{m.qr_value}{m.track ? ` · ${m.track}` : ''}</small>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </form>

          <div className="v-card v-glass">
            <div className="v-count">
              <span className="v-card-label">Sudah klaim</span>
              <span className="v-muted"><strong className="tnum">{stats?.claimed ?? '–'}</strong> / <span className="tnum">{stats?.total ?? '–'}</span> peserta</span>
            </div>
            <div className="v-progress" aria-hidden="true">
              <div style={{ width: stats?.total ? `${Math.round((stats.claimed / stats.total) * 100)}%` : 0 }} />
            </div>
          </div>

          <p className="v-note"><IconAlert size={18} /> Satu peserta hanya bisa klaim satu kali.</p>
        </div>
      </section>

      {view.kind === 'verify' && (
        <VerifyView
          p={view.p}
          staff={staff}
          onNeedStaff={() => setAskStaff(true)}
          onBack={backToScan}
          onSaved={(claim) => { vibrate(80); setView({ kind: 'success', p: view.p, claim }); }}
          onAlreadyClaimed={(claim) => setView({ kind: 'claimed', p: view.p, claim })}
        />
      )}
      {view.kind === 'success' && <SuccessView p={view.p} claim={view.claim} onNext={backToScan} />}
      {view.kind === 'claimed' && <ClaimedView p={view.p} claim={view.claim} onNext={backToScan} />}

      {askStaff && <StaffDialog initial={staff} onSave={saveStaff} onCancel={staff ? () => setAskStaff(false) : undefined} />}
    </main>
  );
}

function VerifyView({ p, staff, onNeedStaff, onBack, onSaved, onAlreadyClaimed }: {
  p: VP; staff: string; onNeedStaff: () => void; onBack: () => void;
  onSaved: (c: Claim) => void; onAlreadyClaimed: (c: Claim) => void;
}) {
  const [code, setCode] = useState('');
  const [confirm, setConfirm] = useState('');
  const [signed, setSigned] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);

  // Size the drawing buffer once (sharp on retina). Deliberately no resize handler: the
  // on-screen keyboard resizes the page, and re-sizing a canvas wipes the signature.
  useEffect(() => {
    const c = canvasRef.current;
    const ctx = c?.getContext('2d');
    if (!c || !ctx) return;
    const r = c.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    c.width = Math.round(r.width * dpr);
    c.height = Math.round(r.height * dpr);
    ctx.lineWidth = 2.6 * dpr;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#04224f';
  }, []);

  // Pointer position in buffer pixels, so strokes stay under the finger even if the box changed size.
  const pos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const c = e.currentTarget;
    const r = c.getBoundingClientRect();
    return [((e.clientX - r.left) * c.width) / r.width, ((e.clientY - r.top) * c.height) / r.height] as const;
  };
  const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const ctx = e.currentTarget.getContext('2d');
    if (!ctx) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const [x, y] = pos(e);
    ctx.beginPath();
    ctx.moveTo(x, y);
    drawing.current = true;
  };
  const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawing.current) return;
    const ctx = e.currentTarget.getContext('2d');
    if (!ctx) return;
    const [x, y] = pos(e);
    ctx.lineTo(x, y);
    ctx.stroke();
    if (!signed) setSigned(true);
  };
  const onUp = () => { drawing.current = false; };
  const clear = () => {
    const c = canvasRef.current;
    c?.getContext('2d')?.clearRect(0, 0, c.width, c.height);
    setSigned(false);
  };

  const norm = (v: string) => v.toUpperCase().replace(/[^A-Z0-9-]/g, '');
  const codeOk = code.replace(/-/g, '').length >= 4;
  const match = codeOk && code === confirm;
  const status =
    !code ? { cls: 'info', text: 'Ketik kode dari kartu voucher. Huruf otomatis kapital.' } :
    !codeOk ? { cls: 'warn', text: 'Kode terlalu pendek, cek lagi kartunya.' } :
    !confirm ? { cls: 'info', text: 'Ketik ulang kode untuk konfirmasi.' } :
    !match ? { cls: 'warn', text: 'Kode tidak sama. Cek karakter 0/O dan 1/I.' } :
    { cls: 'ok', text: 'Kode cocok.' };
  const ready = match && signed && !!staff && !saving;
  const waitText = !match ? 'Lengkapi kode voucher dulu' : !signed ? 'Tunggu tanda tangan peserta' : !staff ? 'Isi nama panitia dulu' : 'Menyimpan…';

  async function save() {
    if (!ready || !canvasRef.current) return;
    setSaving(true);
    setError('');
    try {
      const res = await fetch('/api/voucher/claim', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ participant_id: p.id, voucher_code: code, signature: canvasRef.current.toDataURL('image/png'), staff }),
      });
      const data = await res.json();
      if (data.status === 'success') return onSaved(data.claim);
      if (data.status === 'already_claimed') return onAlreadyClaimed(data.claim);
      if (data.status === 'code_used') setError(`Kode ini sudah dipakai untuk ${data.by}. Cek lagi kartu vouchernya.`);
      else if (data.status === 'not_found') setError('Data peserta tidak ditemukan lagi. Scan ulang QR-nya.');
      else setError(data.message || data.error || 'Gagal menyimpan. Coba lagi.');
    } catch {
      setError('Gagal menyimpan. Cek koneksi internet, lalu coba lagi.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="v-grid">
      <div className="v-panel v-glass" aria-labelledby="data-title">
        <div className="v-row">
          <h2 id="data-title" className="v-eyebrow">DATA PESERTA</h2>
          <span className="v-spacer" />
          {p.checked_in_at
            ? <span className="v-badge"><IconCheck size={14} strokeWidth={3} /> Check-in {time(p.checked_in_at)}</span>
            : <span className="v-badge warn">Belum check-in</span>}
        </div>
        <div>
          <p className="v-name">{p.name || 'Tanpa nama'}</p>
          <p className="v-muted tnum" style={{ marginTop: 4 }}>ID Registrasi {p.qr_value}</p>
        </div>
        <dl className="v-fields">
          <div className="v-field wide"><dt>Perusahaan</dt><dd>{p.company || '—'}</dd></div>
          <div className="v-field"><dt>Jabatan</dt><dd>{p.jabatan || '—'}</dd></div>
          <div className="v-field"><dt>Posisi / Divisi</dt><dd>{p.posisi || '—'}</dd></div>
          <div className="v-field wide"><dt>Track</dt><dd>{p.track || '—'}</dd></div>
        </dl>
        <div className="v-rule" />
        <div className="v-codes">
          <div className="v-code-field">
            <label htmlFor="kode" className="v-label">Kode e-voucher</label>
            <input id="kode" className="v-code-input" value={code} onChange={(e) => setCode(norm(e.target.value))}
              placeholder="Kode di kartu" autoComplete="off" autoCapitalize="characters" autoCorrect="off" spellCheck={false} maxLength={40} />
          </div>
          <div className="v-code-field">
            <label htmlFor="kode2" className="v-label">Ketik ulang kode</label>
            <input id="kode2" className="v-code-input" value={confirm} onChange={(e) => setConfirm(norm(e.target.value))}
              onPaste={(e) => e.preventDefault()}
              placeholder="Ulangi kode" autoComplete="off" autoCapitalize="characters" autoCorrect="off" spellCheck={false} maxLength={40} />
          </div>
        </div>
        <p className={`v-status ${status.cls}`} role="status">{status.text}</p>
        <div className="v-row" style={{ marginTop: 'auto' }}>
          <button type="button" className="v-link" onClick={onBack}><IconArrowLeft size={16} /> Bukan peserta ini? Scan ulang</button>
          <span className="v-spacer" />
          <span className="v-muted">Data salah? Catat, lalu lapor ke admin</span>
        </div>
      </div>

      <div className="v-panel v-glass" aria-labelledby="ttd-title">
        <div>
          <h2 id="ttd-title" className="v-eyebrow">TANDA TANGAN PESERTA</h2>
          <p className="v-muted" style={{ marginTop: 6, fontSize: 14 }}>Tanda tangani di dalam kotak dengan jari atau stylus.</p>
        </div>
        <div className="v-sign">
          <canvas ref={canvasRef} aria-label="Area tanda tangan"
            onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} />
          {!signed && <span className="v-sign-hint">Tanda tangan di sini</span>}
          <span className="v-sign-line" aria-hidden="true">×</span>
          <span className="v-sign-name">{p.name}</span>
        </div>
        <p className="v-muted" style={{ fontSize: 13, lineHeight: 1.5 }}>
          Dengan menandatangani, saya menyatakan telah menerima e-voucher dengan kode di samping.
        </p>
        {error && <div className="alert alert-danger" role="alert"><IconAlert size={18} /> <span>{error}</span></div>}
        <div className="v-actions">
          <button type="button" className="v-btn v-glass" onClick={clear}><IconRotate size={18} /> Ulangi</button>
          {!staff ? (
            <button type="button" className="v-btn v-btn-gold" onClick={onNeedStaff}>Isi nama panitia dulu</button>
          ) : (
            <button type="button" className="v-btn v-btn-gold" onClick={save} disabled={!ready}>
              {ready ? 'Simpan & Selesai' : waitText}
            </button>
          )}
        </div>
      </div>
    </section>
  );
}

function SuccessView({ p, claim, onNext }: { p: VP; claim: Claim; onNext: () => void }) {
  useEffect(() => {
    const t = setTimeout(onNext, 5000);
    return () => clearTimeout(t);
  }, [onNext]);
  return (
    <section className="v-center">
      <div className="v-result v-glass" role="status">
        <div className="v-result-icon"><IconCheck size={52} strokeWidth={3} /></div>
        <div>
          <h1>Voucher berhasil diklaim</h1>
          <p className="v-muted" style={{ marginTop: 8, fontSize: 17 }}>{p.name} · {p.company || '—'}</p>
        </div>
        <div className="v-code-box"><span className="v-label">Kode e-voucher</span><strong>{claim.code}</strong></div>
        <p className="v-muted tnum">Tercatat {time(claim.claimed_at)} WIB · No. klaim {claim.no}</p>
        <button type="button" className="v-btn v-btn-gold" style={{ width: '100%' }} onClick={onNext}>
          <IconScan size={20} /> Scan peserta berikutnya
        </button>
        <p className="v-muted">Kembali ke scanner otomatis dalam 5 detik</p>
      </div>
    </section>
  );
}

function ClaimedView({ p, claim, onNext }: { p: VP; claim: Claim; onNext: () => void }) {
  return (
    <section className="v-center">
      <div className="v-result v-glass is-warn" role="alert">
        <div className="v-result-icon warn"><IconAlert size={44} /></div>
        <div>
          <h1>Peserta ini sudah klaim voucher</h1>
          <p className="v-muted" style={{ marginTop: 8, fontSize: 16 }}>Klaim kedua tidak bisa disimpan.</p>
        </div>
        <dl className="v-fields" style={{ width: '100%', textAlign: 'left' }}>
          <div className="v-field"><dt>Nama</dt><dd>{p.name || '—'}</dd></div>
          <div className="v-field"><dt>Diklaim</dt><dd className="tnum">{time(claim.claimed_at)} WIB{claim.staff ? ` · oleh ${claim.staff}` : ''}</dd></div>
          <div className="v-field wide"><dt>Kode yang sudah diberikan</dt><dd className="v-mono">{claim.code}</dd></div>
        </dl>
        <button type="button" className="v-btn v-btn-cyan" style={{ width: '100%' }} onClick={onNext}>Kembali ke scanner</button>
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
        <h2 id="staff-title" style={{ fontSize: 20, fontWeight: 800 }}>Nama panitia</h2>
        <p className="v-muted" style={{ fontSize: 14 }}>Dicatat di setiap klaim dan tanda terima. Tersimpan di tablet ini.</p>
        <label htmlFor="staff" className="sr-only">Nama panitia</label>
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
