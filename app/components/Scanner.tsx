'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Participant } from '@/lib/db';

/** What the scan APIs return (lib/db scanView): no raw_data, plus the configured third field. */
type ScanParticipant = Pick<Participant, 'qr_value' | 'name' | 'company' | 'checked_in_at' | 'checked_in_device' | 'checked_in_staff'>
  & { extra: { label: string; value: string | null } | null };
import { playSound, unlockAudio } from '@/lib/sound';
import {
  IconAlert, IconArrowLeft, IconCameraOff, IconCheck, IconKeyboard, IconWifiOff, IconX,
} from './Icons';

type ScanResult =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'success'; participant: ScanParticipant }
  | { kind: 'duplicate'; participant: ScanParticipant; first: { at: string | null; by: string | null } }
  | { kind: 'not_checked_in'; participant: ScanParticipant }
  | { kind: 'not_found'; code: string }
  | { kind: 'error' };

type CameraState = 'starting' | 'live' | 'denied';

// The check-in and check-out stations share this screen; only the endpoint and wording differ.
const MODES = {
  checkin: {
    api: '/api/checkin',
    label: 'Check-in',
    success: { title: 'Check-in Berhasil', sub: 'Silakan masuk' },
    duplicate: { title: 'Sudah Check-in', sub: 'QR ini sudah pernah dipakai', first: 'Check-in pertama' },
  },
  checkout: {
    api: '/api/voucher/claim',
    label: 'Check-out',
    success: { title: 'Check-out Berhasil', sub: 'Data check-out telah tercatat' },
    duplicate: { title: 'Sudah Check-out', sub: 'Peserta ini sudah pernah check-out', first: 'Check-out pertama' },
  },
} as const;
type Mode = keyof typeof MODES;

// Officer name, shared by /scan and /voucher on the same browser (same localStorage key),
// so filling it in on one station carries over to the other.
const STAFF_KEY = 'kmfest-staff-name';
const DEVICE_KEY = 'kmfest-device-name';

/** Device label for the exports: ?device=Gate-A in the URL, else a stable random id per browser. */
function getDeviceName(): string {
  try {
    const fromUrl = new URLSearchParams(window.location.search).get('device');
    if (fromUrl) localStorage.setItem(DEVICE_KEY, fromUrl);
    let name = localStorage.getItem(DEVICE_KEY);
    if (!name) {
      name = `HP-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
      localStorage.setItem(DEVICE_KEY, name);
    }
    return name;
  } catch {
    return 'HP-UNKNOWN';
  }
}

function vibrate(pattern: number | number[]) {
  try { navigator.vibrate?.(pattern); } catch { /* not supported */ }
}

export default function Scanner({ mode }: { mode: Mode }) {
  const m = MODES[mode];
  const [camera, setCamera] = useState<CameraState>('starting');
  const [result, setResult] = useState<ScanResult>({ kind: 'idle' });
  const [sessionCount, setSessionCount] = useState(0);
  const [manualOpen, setManualOpen] = useState(false);
  const [manualCode, setManualCode] = useState('');
  const [retryKey, setRetryKey] = useState(0);

  const scannerRef = useRef<any>(null);
  const busyRef = useRef(false);
  const deviceRef = useRef('');
  const staffRef = useRef('');
  const [staff, setStaff] = useState('');
  const [askStaff, setAskStaff] = useState(false);
  const [soundOn, setSoundOn] = useState(true);

  // The officer's name is recorded with every check-in/check-out (exports, PDF, Excel).
  useEffect(() => {
    let saved = '';
    try { saved = localStorage.getItem(STAFF_KEY) || ''; } catch { /* private mode */ }
    setStaff(saved);
    staffRef.current = saved;
    deviceRef.current = getDeviceName();
    if (!saved) setAskStaff(true);
  }, []);

  // Phones block audio until the page is touched: any tap unlocks it.
  useEffect(() => {
    const unlock = () => { unlockAudio().then(setSoundOn); };
    unlock();
    window.addEventListener('pointerdown', unlock);
    return () => window.removeEventListener('pointerdown', unlock);
  }, []);

  function saveStaff(name: string) {
    const clean = name.trim().slice(0, 60);
    if (!clean) return;
    try { localStorage.setItem(STAFF_KEY, clean); } catch { /* private mode */ }
    setStaff(clean);
    staffRef.current = clean;
    setAskStaff(false);
  }

  const resume = useCallback(() => {
    setResult({ kind: 'idle' });
    busyRef.current = false;
    try { scannerRef.current?.resume(); } catch { /* scanner not paused */ }
  }, []);

  const submit = useCallback(async (raw: string) => {
    const code = raw.trim().toUpperCase();
    if (!code || busyRef.current) return;
    busyRef.current = true;
    try { scannerRef.current?.pause(true); } catch { /* not running */ }
    setResult({ kind: 'loading' });

    let next: ScanResult;
    try {
      const res = await fetch(m.api, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ qr_value: code, device: deviceRef.current, staff: staffRef.current }),
      });
      const data = await res.json();
      if (!res.ok || data.status === 'error') next = { kind: 'error' };
      else if (data.status === 'success') next = { kind: 'success', participant: data.participant };
      else if (data.status === 'not_checked_in') next = { kind: 'not_checked_in', participant: data.participant };
      else if (data.status === 'duplicate') {
        const p = data.participant;
        next = { kind: 'duplicate', participant: p, first: data.checkout ?? { at: p.checked_in_at, by: p.checked_in_staff || p.checked_in_device } };
      }
      else next = { kind: 'not_found', code };
    } catch {
      next = { kind: 'error' };
    }

    setResult(next);
    if (next.kind === 'success') { setSessionCount((n) => n + 1); vibrate(80); playSound('success'); }
    else { vibrate([60, 60, 60]); playSound(next.kind === 'duplicate' ? 'duplicate' : 'error'); }
    // No auto-dismiss: the result stays until the operator taps it (resume).
  }, [m.api]);

  useEffect(() => {
    let cancelled = false;
    setCamera('starting');

    (async () => {
      try {
        const { Html5Qrcode, Html5QrcodeSupportedFormats } = await import('html5-qrcode');
        if (cancelled) return;
        const scanner = new Html5Qrcode('reader', {
          verbose: false,
          // QR only: skips trying ~15 other barcode formats on every frame.
          formatsToSupport: [Html5QrcodeSupportedFormats.QR_CODE],
          // Native BarcodeDetector (Chrome Android) when available: faster and far better with
          // low-contrast codes (e.g. a dim phone screen). Falls back to the JS decoder (iOS Safari).
          useBarCodeDetectorIfSupported: true,
          experimentalFeatures: { useBarCodeDetectorIfSupported: true },
        } as any);
        scannerRef.current = scanner;
        await scanner.start(
          { facingMode: 'environment' },
          {
            fps: 10,
            // Default stream is often 640x480; more pixels per QR module helps with dim/blurry codes.
            videoConstraints: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } },
          },
          (text: string) => submit(text),
          () => { /* per-frame misses are normal while aiming */ },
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
  }, [retryKey, submit]);

  function onManualSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!manualCode.trim()) return;
    submit(manualCode);
    setManualCode('');
  }

  return (
    <main className="scanner">
      <header className="scanner-bar">
        <Link href="/" className="icon-btn" aria-label="Kembali ke beranda">
          <IconArrowLeft size={20} />
        </Link>
        <img className="scanner-brand" src="/brand/web/astra-logo-white.png" alt="" aria-hidden="true" />
        <div className="topbar-text">
          <h1 className="sr-only">{m.label}</h1>
          <p style={{ fontSize: 12, opacity: 0.7, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            <button type="button" className="staff-link" onClick={() => setAskStaff(true)}>
              {mode === 'checkout' ? 'Check-out' : 'Check-in'} · Petugas: {staff || 'belum diisi'}
            </button>
          </p>
        </div>
        {!soundOn && (
          <button type="button" className="stat-chip stat-chip-btn" onClick={() => unlockAudio().then(setSoundOn)}>
            Aktifkan suara
          </button>
        )}
        <span className="stat-chip" aria-live="polite">
          <IconCheck size={14} /> <span className="tnum">{sessionCount}</span> sesi ini
        </span>
      </header>

      <section className="scanner-stage" aria-label="Area kamera">
        <div id="reader" />
        {camera !== 'denied' && (
          <>
            <div className="viewfinder" aria-hidden="true">
              <i /><i /><i /><i />
              {camera === 'live' && <div className="scanline" />}
            </div>
            {result.kind === 'idle' && (
              <p className="scanner-hint">
                {camera === 'live' ? 'Arahkan kamera ke QR code peserta' : 'Menyalakan kamera…'}
              </p>
            )}
          </>
        )}

        {camera === 'denied' && (
          <div className="camera-error" role="alert">
            <div className="result-icon"><IconCameraOff size={40} /></div>
            <p style={{ fontSize: 20, fontWeight: 700 }}>Kamera tidak bisa diakses</p>
            <p style={{ fontSize: 14, opacity: 0.8, maxWidth: 320 }}>
              Izinkan akses kamera di pengaturan browser untuk halaman ini. Pastikan dibuka di Chrome/Safari
              (bukan browser dalam aplikasi chat), lalu coba lagi.
            </p>
            <button className="btn btn-primary" onClick={() => setRetryKey((k) => k + 1)}>Coba lagi</button>
            <p style={{ fontSize: 13, opacity: 0.7 }}>Atau ketik kode manual di bawah.</p>
          </div>
        )}
      </section>

      <footer className="scanner-foot" style={{ visibility: result.kind === 'idle' ? 'visible' : 'hidden' }}>
        {manualOpen || camera === 'denied' ? (
          <form onSubmit={onManualSubmit} style={{ display: 'flex', gap: 10, width: '100%' }}>
            <label htmlFor="manual-code" className="sr-only">
              Kode unik peserta
            </label>
            <input
              id="manual-code"
              className="input"
              placeholder="Kode, mis. KMF-26C9FE4C"
              autoCapitalize="characters"
              autoComplete="off"
              value={manualCode}
              onChange={(e) => setManualCode(e.target.value)}
            />
            <button type="submit" className="btn btn-primary" disabled={!manualCode.trim()}>Cek</button>
          </form>
        ) : (
          <button className="btn btn-ghost" style={{ background: 'rgba(255,255,255,0.08)', color: '#fff', borderColor: 'rgba(255,255,255,0.14)' }} onClick={() => setManualOpen(true)}>
            <IconKeyboard size={20} /> Input kode manual
          </button>
        )}
      </footer>

      {result.kind !== 'idle' && <ResultSheet result={result} mode={mode} onDismiss={resume} />}

      {askStaff && (
        <StaffDialog initial={staff} onSave={saveStaff} onCancel={staff ? () => setAskStaff(false) : undefined} />
      )}
    </main>
  );
}

function ResultSheet({ result, mode, onDismiss }: { result: ScanResult; mode: Mode; onDismiss: () => void }) {
  const m = MODES[mode];
  if (result.kind === 'loading') {
    return (
      <div className="result result-loading" role="status" aria-live="assertive">
        <div className="spinner" />
        <p style={{ fontSize: 15, fontWeight: 600 }}>Memeriksa…</p>
      </div>
    );
  }
  if (result.kind === 'idle') return null;

  const config = {
    success: { cls: 'result-success', icon: <IconCheck size={26} strokeWidth={3} />, ...m.success },
    duplicate: { cls: 'result-duplicate', icon: <IconAlert size={24} />, ...m.duplicate },
    not_checked_in: { cls: 'result-notfound', icon: <IconX size={26} strokeWidth={3} />, title: 'Belum Check-in', sub: 'Check-out hanya untuk peserta yang sudah check-in' },
    not_found: { cls: 'result-notfound', icon: <IconX size={26} strokeWidth={3} />, title: 'Tidak Terdaftar', sub: 'Kode tidak ada di data peserta' },
    error: { cls: 'result-error', icon: <IconWifiOff size={24} />, title: 'Gagal Memeriksa', sub: 'Cek koneksi internet, lalu scan ulang' },
  }[result.kind];

  const p = result.kind === 'success' || result.kind === 'duplicate' || result.kind === 'not_checked_in' ? result.participant : null;

  return (
    <div
      className={`result ${config.cls}`}
      role="alertdialog"
      aria-live="assertive"
      aria-label={config.title}
      onClick={onDismiss}
    >
      <div className="result-head">
        <div className="result-icon">{config.icon}</div>
        <div>
          <h2 className="result-title">{config.title}</h2>
          <p className="result-sub">{config.sub}</p>
        </div>
      </div>

      {p && (
        <div className="result-card">
          <p className="result-name">{p.name || 'Tanpa nama'}</p>
          <p className="result-company">{p.company || '—'}</p>
          <dl className="result-grid">
            {p.extra && (<div>
              <dt>{p.extra.label}</dt>
              <dd><span className="track-badge">{p.extra.value || '—'}</span></dd>
            </div>)}
            <div>
              <dt>Kode</dt>
              <dd className="tnum" style={{ fontSize: 14 }}>{p.qr_value}</dd>
            </div>
            {result.kind === 'duplicate' && result.first.at && (
              <div style={{ gridColumn: '1 / -1' }}>
                <dt>{m.duplicate.first}</dt>
                <dd className="tnum">
                  {new Date(result.first.at).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}
                  {result.first.by ? ` · ${result.first.by}` : ''}
                </dd>
              </div>
            )}
          </dl>
          {result.kind === 'not_checked_in' && (
            <p style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 8 }}>Hubungi Leader untuk verifikasi lebih lanjut.</p>
          )}
        </div>
      )}

      {result.kind === 'not_found' && (
        <div className="result-card" style={{ textAlign: 'center' }}>
          <p style={{ fontSize: 12, color: 'var(--text-subtle)', fontWeight: 600, letterSpacing: '0.06em' }}>KODE TERBACA</p>
          <p className="tnum" style={{ fontSize: 20, fontWeight: 800, marginTop: 4, wordBreak: 'break-all' }}>{result.code}</p>
          <p style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 8 }}>Hubungi Leader untuk verifikasi lebih lanjut.</p>
        </div>
      )}

      <div className="result-foot">
        <p className="result-tap">Ketuk panel ini untuk scan berikutnya</p>
      </div>
    </div>
  );
}

function StaffDialog({ initial, onSave, onCancel }: { initial: string; onSave: (n: string) => void; onCancel?: () => void }) {
  const [name, setName] = useState(initial);
  return (
    <div className="staff-overlay">
      <form className="card staff-dialog" role="dialog" aria-modal="true" aria-labelledby="staff-title"
        onSubmit={(e) => { e.preventDefault(); onSave(name); }}>
        <h2 id="staff-title" className="card-title">Nama Petugas</h2>
        <p className="card-sub">Dicatat pada setiap data check-in dan check-out. Tersimpan di perangkat ini dan otomatis terpakai di halaman check-in maupun check-out.</p>
        <label htmlFor="staff" className="sr-only">Nama petugas</label>
        <input id="staff" className="input" value={name} onChange={(e) => setName(e.target.value)} autoFocus
          autoComplete="name" maxLength={60} placeholder="Nama lengkap" />
        <div style={{ display: 'flex', gap: 10 }}>
          {onCancel && <button type="button" className="btn btn-ghost" style={{ color: 'var(--text)', borderColor: 'var(--border)' }} onClick={onCancel}>Batal</button>}
          <button type="submit" className="btn btn-primary" disabled={!name.trim()}>Simpan</button>
        </div>
      </form>
    </div>
  );
}
