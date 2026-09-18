import Link from 'next/link';
import { EVENT } from '@/lib/event';
import { IconCalendar, IconChart, IconChevronRight, IconLock, IconScan, IconUpload } from './components/Icons';

export default function HomePage() {
  return (
    <main className="page">
      <section className="hero" aria-labelledby="event-title">
        {/* Compass motif and logo come from the event key visual (public/brand/web). */}
        <img className="hero-compass" src="/brand/web/compass.png" alt="" aria-hidden="true" />
        <img className="hero-logo" src="/brand/web/astra-logo-white.png" alt="Astra" />
        <h1 id="event-title" className="hero-title">{EVENT.name}</h1>
        <p className="hero-tagline">{EVENT.tagline}</p>
        <p className="hero-meta"><IconCalendar size={16} /> {EVENT.dateLabel}</p>
      </section>

      <p className="eyebrow">Pilih peran Anda</p>

      <nav aria-label="Pilih sesi" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <Link href="/scan" className="role-card">
          <span className="role-icon"><IconScan size={28} /></span>
          <span className="role-body">
            <span className="role-title" style={{ display: 'block' }}>Scanner</span>
            <span className="role-desc" style={{ display: 'block' }}>
              Panitia Check-in — scan QR peserta di pintu masuk
            </span>
          </span>
          <IconChevronRight className="role-chevron" />
        </Link>

        <Link href="/dashboard" className="role-card">
          <span className="role-icon role-icon-accent"><IconChart size={28} /></span>
          <span className="role-body">
            <span className="role-title" style={{ display: 'block' }}>Dashboard</span>
            <span className="role-desc" style={{ display: 'block' }}>
              Event Leader — pantau progres & rekomendasi Open Gate
            </span>
          </span>
          <IconChevronRight className="role-chevron" />
        </Link>
      </nav>

      <div style={{ flex: 1 }} />

      <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
        <Link href="/upload" className="setup-link">
          <IconUpload size={18} /> Setup: upload data peserta
        </Link>
        <Link href="/admin" className="setup-link">
          <IconLock size={18} /> Admin: threshold & export CSV
        </Link>
      </div>
    </main>
  );
}
