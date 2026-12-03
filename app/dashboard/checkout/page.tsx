'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { IconArrowLeft } from '../../components/Icons';
import { Donut } from '../../components/Donut';

type Track = { label: string; total: number; checkedIn: number; checkedOut: number };
type Stats = {
  total: number;
  claimed: number;
  checkedIn: number;
  tracks: Track[];
  constraintLabel: string;
  grouped: boolean;
  eventName: string;
  lastCheckOut: string | null;
};

const POLL_MS = 4000;
const pct = (n: number, d: number) => (d > 0 ? Math.round((n / d) * 100) : 0);

/** Leader view for the closing session: check-out progress per Track. Same polling as /dashboard. */
export default function CheckoutDashboardPage() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [offline, setOffline] = useState(false);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;

    async function poll() {
      if (document.visibilityState === 'visible') {
        try {
          const res = await fetch('/api/voucher', { cache: 'no-store' });
          if (!res.ok) throw new Error(String(res.status));
          const data: Stats = await res.json();
          if (!cancelled) { setStats(data); setOffline(false); setUpdatedAt(new Date()); }
        } catch {
          if (!cancelled) setOffline(true);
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
          <h1 className="topbar-title">Dashboard Check-out</h1>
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
          <div className="skeleton" style={{ height: 76 }} />
          <div className="skeleton" style={{ height: 240 }} />
        </div>
      ) : (
        <>
          <section className="kpis" aria-label="Ringkasan">
            <div className="kpi">
              <p className="kpi-label">Check-out</p>
              <p className="kpi-value tnum">{stats.claimed}</p>
            </div>
            <div className="kpi">
              <p className="kpi-label">Hadir</p>
              <p className="kpi-value tnum">{stats.checkedIn}</p>
            </div>
            <div className="kpi">
              <p className="kpi-label">Terdaftar</p>
              <p className="kpi-value tnum">{stats.total}</p>
            </div>
          </section>

          {!stats.grouped && (
            // Check-out requires check-in, so progress is measured against attendees, not registrants.
            <Donut
              title="Check-out peserta"
              part={stats.claimed}
              total={stats.checkedIn}
              caption={`${stats.claimed} dari ${stats.checkedIn} yang hadir`}
            />
          )}

          {stats.grouped && (<section className="card" aria-labelledby="track-heading">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 }}>
              <h2 id="track-heading" className="card-title">Check-out per {stats.constraintLabel}</h2>
              <span className="card-sub tnum">{pct(stats.claimed, stats.total)}% dari peserta terdaftar</span>
            </div>
            {stats.tracks.length === 0 ? (
              <p className="card-sub" style={{ marginTop: 16 }}>Belum ada data peserta.</p>
            ) : (
              <ul className="track-list" style={{ listStyle: 'none', padding: 0, margin: '16px 0 0' }}>
                {stats.tracks.map((t) => {
                  const p = pct(t.checkedOut, t.total);
                  return (
                    <li key={t.label}>
                      <div className="track-row-head">
                        <span className="track-name">{t.label}</span>
                        <span className="track-pct tnum">{t.checkedOut}</span>
                      </div>
                      <div className="bar" role="progressbar" aria-label={`${t.label}: ${t.checkedOut} dari ${t.total} peserta check-out`}
                        aria-valuenow={p} aria-valuemin={0} aria-valuemax={100}>
                        <div className="bar-fill" style={{ width: `${Math.min(p, 100)}%` }} />
                      </div>
                      <p className="track-count tnum">
                        {t.checkedOut} dari {t.total} peserta sudah check-out
                      </p>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>)}

          <p className="card-sub tnum" style={{ textAlign: 'center', color: 'var(--on-blue-muted)' }}>
            {offline
              ? 'Koneksi terputus, mencoba menghubungkan kembali…'
              : `Diperbarui ${secondsAgo === null || secondsAgo < 2 ? 'baru saja' : `${secondsAgo} detik lalu`}`}
            {stats.lastCheckOut &&
              ` · Check-out terakhir ${new Date(stats.lastCheckOut).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' })}`}
          </p>
        </>
      )}
    </main>
  );
}
