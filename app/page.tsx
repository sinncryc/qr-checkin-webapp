import Link from 'next/link';
import { getSettings } from '@/lib/db';
import { IconCalendar, IconChart, IconChevronRight, IconLock, IconScan, IconTicket } from './components/Icons';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const s = await getSettings();
  return (
    <main className="page">
      <section className="hero" aria-labelledby="event-title">
        <img className="hero-logo" src="/brand/web/astra-logo-white.png" alt="Astra" />
        <h1 id="event-title" className="hero-title">{s.eventName}</h1>
        {s.eventDate && <p className="hero-meta"><IconCalendar size={16} /> {s.eventDate}</p>}
      </section>

      <p className="eyebrow">Pilih peran Anda</p>

      <nav aria-label="Pilih sesi" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <Link href="/scan" className="role-card">
          <span className="role-icon"><IconScan size={28} /></span>
          <span className="role-body">
            <span className="role-title" style={{ display: 'block' }}>Check-in</span>
            <span className="role-desc" style={{ display: 'block' }}>Tim Registrasi</span>
          </span>
          <IconChevronRight className="role-chevron" />
        </Link>

        <Link href="/dashboard" className="role-card">
          <span className="role-icon role-icon-accent"><IconChart size={28} /></span>
          <span className="role-body">
            <span className="role-title" style={{ display: 'block' }}>Dashboard Check-in</span>
            <span className="role-desc" style={{ display: 'block' }}>Leader</span>
          </span>
          <IconChevronRight className="role-chevron" />
        </Link>

        {s.checkoutEnabled && (
          <>
        <Link href="/voucher" className="role-card">
          <span className="role-icon"><IconTicket size={28} /></span>
          <span className="role-body">
            <span className="role-title" style={{ display: 'block' }}>Check-out</span>
            <span className="role-desc" style={{ display: 'block' }}>Tim Check Out</span>
          </span>
          <IconChevronRight className="role-chevron" />
        </Link>

        <Link href="/dashboard/checkout" className="role-card">
          <span className="role-icon role-icon-accent"><IconChart size={28} /></span>
          <span className="role-body">
            <span className="role-title" style={{ display: 'block' }}>Dashboard Check-out</span>
            <span className="role-desc" style={{ display: 'block' }}>Leader</span>
          </span>
          <IconChevronRight className="role-chevron" />
        </Link>
          </>
        )}
      </nav>

      <div style={{ flex: 1 }} />

      <Link href="/admin" className="setup-link">
        <IconLock size={18} /> Admin
      </Link>
    </main>
  );
}
