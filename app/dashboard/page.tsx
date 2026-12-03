'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { IconArrowLeft, IconDoorOpen, IconLock } from '../components/Icons';
import { Donut, fmtPct } from '../components/Donut';

type Track = { label: string; checkedIn: number; total: number; pct: number };
type Stats = {
  tracks: Track[];
  canOpenGate: boolean;
  thresholdPct: number;
  constraintLabel: string;
  grouped: boolean;
  gateEnabled: boolean;
  eventName: string;
  totalCheckedIn: number;
  totalParticipants: number;
  lastCheckIn: string | null;
};

const POLL_MS = 4000;

export default function DashboardPage() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [offline, setOffline] = useState(false);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;

    async function poll() {
      // Skip network work while the tab/phone screen is hidden; resume on return.
      if (document.visibilityState === 'visible') {
        try {
          const res = await fetch('/api/stats', { cache: 'no-store' });
          if (!res.ok) throw new Error(String(res.status));
          const data: Stats = await res.json();
          if (!cancelled) { setStats(data); setOffline(false); setUpdatedAt(new Date()); }
        } catch {
          if (!cancelled) setOffline(true); // passive display: retry quietly next tick
        }
      }
      if (!cancelled) timer = setTimeout(poll, POLL_MS);
    }

    const onVisible = () => { if (document.visibilityState === 'visible') { clearTimeout(timer); poll(); } };
    document.addEventListener('visibilitychange', onVisible);
    const clock = setInterval(() => setNow(Date.now()), 1000);
    poll();

    return () => {
      cancelled = true;
      clearTimeout(timer);
      clearInterval(clock);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  const secondsAgo = updatedAt ? Math.max(0, Math.round((now - updatedAt.getTime()) / 1000)) : null;

  return (
    <main className="page">
      <header className="topbar">
        <Link href="/" className="icon-btn" aria-label="Kembali ke beranda"><IconArrowLeft size={20} /></Link>
        <div className="topbar-text">
          <h1 className="topbar-title">Dashboard</h1>
          <p className="topbar-sub">Leader · {stats?.eventName ?? '…'}</p>
        </div>
        {offline ? (
          <span className="pill pill-danger"><span className="dot" /> Offline</span>
        ) : (
          <span className="pill pill-success"><span className="dot dot-live" /> Live</span>
        )}
      </header>

      {!stats ? (
        <div aria-busy="true" aria-label="Memuat data" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="skeleton" style={{ height: 96 }} />
          <div className="skeleton" style={{ height: 76 }} />
          <div className="skeleton" style={{ height: 240 }} />
        </div>
      ) : (
        <>
          {stats.gateEnabled && <GateBanner stats={stats} />}

          <section className="kpis" aria-label="Ringkasan">
            <div className="kpi">
              <p className="kpi-label">Hadir</p>
              <p className="kpi-value tnum">{stats.totalCheckedIn}</p>
            </div>
            <div className="kpi">
              <p className="kpi-label">Terdaftar</p>
              <p className="kpi-value tnum">{stats.totalParticipants}</p>
            </div>
            <div className="kpi">
              <p className="kpi-label">Kehadiran</p>
              <p className="kpi-value tnum">
                {fmtPct(stats.totalCheckedIn, stats.totalParticipants)}
                <small>%</small>
              </p>
            </div>
          </section>

          {!stats.grouped && (
            <Donut
              title="Kehadiran peserta"
              part={stats.totalCheckedIn}
              total={stats.totalParticipants}
              caption={`${stats.totalCheckedIn} dari ${stats.totalParticipants} hadir`}
              thresholdPct={stats.gateEnabled ? stats.thresholdPct : null}
            />
          )}

          {stats.grouped && (<section className="card" aria-labelledby="track-heading">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 }}>
              <h2 id="track-heading" className="card-title">Check-in per {stats.constraintLabel}</h2>
              <span className="card-sub">Target ≥{stats.thresholdPct}%</span>
            </div>
            <TrackBars tracks={stats.tracks} thresholdPct={stats.thresholdPct} />
            <div className="legend" aria-hidden="true">
              <span><i className="swatch" style={{ background: 'var(--kv-sky)' }} /> Di bawah target</span>
              <span><i className="swatch" style={{ background: 'var(--bar-done)' }} /> Target tercapai</span>
              <span><i className="swatch" style={{ background: 'var(--text)', opacity: 0.5, width: 3 }} /> Batas {stats.thresholdPct}%</span>
            </div>
          </section>)}

          <p className="card-sub tnum" style={{ textAlign: 'center', color: 'var(--on-blue-muted)' }}>
            {offline
              ? 'Koneksi terputus, mencoba lagi…'
              : `Diperbarui ${secondsAgo === null || secondsAgo < 2 ? 'baru saja' : `${secondsAgo} detik lalu`}`}
            {stats.lastCheckIn &&
              ` · Check-in terakhir ${new Date(stats.lastCheckIn).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}`}
          </p>
        </>
      )}
    </main>
  );
}

function GateBanner({ stats }: { stats: Stats }) {
  const open = stats.canOpenGate;
  const behind = stats.tracks.filter((t) => t.total > 0 && t.pct < stats.thresholdPct);
  return (
    <section className={`gate ${open ? 'gate-open' : 'gate-closed'}`} role="status" aria-live="polite">
      <div className="gate-icon">{open ? <IconDoorOpen size={30} /> : <IconLock size={28} />}</div>
      <div style={{ minWidth: 0 }}>
        <p className="gate-label">Rekomendasi</p>
        <p className="gate-title">{open ? 'Sudah Bisa Open Gate' : 'Belum Bisa Open Gate'}</p>
        <p className="gate-note">
          {stats.tracks.length === 0
            ? 'Belum ada data peserta'
            : !stats.grouped
              ? `Kehadiran ${stats.tracks[0].pct}% · target ≥${stats.thresholdPct}%`
              : open
                ? `Semua ${stats.constraintLabel} sudah ≥${stats.thresholdPct}% hadir`
                : `Menunggu: ${behind.map((t) => `${t.label} (${t.pct}%)`).join(', ')}`}
        </p>
      </div>
    </section>
  );
}

function TrackBars({ tracks, thresholdPct }: { tracks: Track[]; thresholdPct: number }) {
  if (tracks.length === 0) {
    return <p className="card-sub" style={{ marginTop: 16 }}>Belum ada data peserta. Upload data lewat halaman Setup.</p>;
  }
  return (
    <ul className="track-list" style={{ listStyle: 'none', padding: 0, margin: '16px 0 0' }}>
      {tracks.map((t) => {
        const done = t.pct >= thresholdPct;
        return (
          <li key={t.label}>
            <div className="track-row-head">
              <span className="track-name">
                {t.label}
                {done && <span className="pill pill-success">Tercapai</span>}
              </span>
              <span className="track-pct tnum">{t.pct}%</span>
            </div>
            <div
              className="bar"
              role="progressbar"
              aria-label={`${t.label}: ${t.checkedIn} dari ${t.total} hadir`}
              aria-valuenow={t.pct}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <div className={`bar-fill${done ? ' done' : ''}`} style={{ width: `${Math.min(t.pct, 100)}%` }} />
              <div className="bar-threshold" style={{ left: `${thresholdPct}%` }} />
            </div>
            <p className="track-count tnum">
              {t.checkedIn} dari {t.total} hadir
              {!done && t.total > 0 && ` · butuh ${Math.max(0, Math.ceil((thresholdPct * t.total) / 100) - t.checkedIn)} lagi`}
            </p>
          </li>
        );
      })}
    </ul>
  );
}
