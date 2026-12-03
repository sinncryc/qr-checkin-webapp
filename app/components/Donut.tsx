/** One decimal under 10% so the first scans don't read as "0%". */
export function fmtPct(part: number, total: number) {
  const pct = total ? (part / total) * 100 : 0;
  return pct > 0 && pct < 10 ? pct.toFixed(1).replace('.', ',') : String(Math.round(pct));
}

/**
 * Progress ring with the percentage in the middle. Used by both dashboards when the import
 * had no group column. thresholdPct draws a target tick and a "butuh n lagi" line.
 */
export function Donut({ title, part, total, caption, thresholdPct = null }: {
  title: string;
  part: number;
  total: number;
  caption: string;
  thresholdPct?: number | null;
}) {
  const pct = total ? (part / total) * 100 : 0;
  const shown = fmtPct(part, total);
  const done = thresholdPct !== null && pct >= thresholdPct;
  const need = thresholdPct === null ? 0 : Math.max(0, Math.ceil((thresholdPct * total) / 100) - part);
  const r = 80;
  const c = 2 * Math.PI * r;
  // Target tick: a short radial line at thresholdPct of the circle, starting at 12 o'clock.
  const a = ((thresholdPct ?? 0) / 100) * 2 * Math.PI - Math.PI / 2;
  const tick = (d: number) => [100 + (r + d) * Math.cos(a), 100 + (r + d) * Math.sin(a)];

  return (
    <section className="card" aria-labelledby="donut-heading">
      <h2 id="donut-heading" className="card-title">{title}</h2>
      <div style={{ position: 'relative', width: 'min(240px, 70vw)', margin: '16px auto 0' }}>
        <svg viewBox="0 0 200 200" role="img" aria-label={`${caption} (${shown}%)`}>
          <circle cx="100" cy="100" r={r} fill="none" stroke="var(--bar-track)" strokeWidth="22" />
          <circle
            cx="100" cy="100" r={r} fill="none"
            stroke={done ? 'var(--bar-done)' : 'var(--bar-fill)'} strokeWidth="22" strokeLinecap={pct > 0 ? 'round' : 'butt'}
            strokeDasharray={`${(Math.min(pct, 100) / 100) * c} ${c}`}
            transform="rotate(-90 100 100)"
            style={{ transition: 'stroke-dasharray 0.6s var(--ease)' }}
          />
          {thresholdPct !== null && (
            <line x1={tick(-13)[0]} y1={tick(-13)[1]} x2={tick(13)[0]} y2={tick(13)[1]}
              stroke="var(--text)" strokeOpacity="0.5" strokeWidth="3" strokeLinecap="round" />
          )}
        </svg>
        <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center' }}>
          <span className="tnum" style={{ fontSize: 44, fontWeight: 800, letterSpacing: '-0.02em', lineHeight: 1, color: 'var(--text)' }}>
            {shown}<small style={{ fontSize: 20, fontWeight: 700, color: 'var(--text-subtle)' }}>%</small>
          </span>
          <span className="card-sub tnum" style={{ marginTop: 6, maxWidth: '62%' }}>{caption}</span>
        </div>
      </div>
      {thresholdPct !== null && (
        <p className="card-sub tnum" style={{ textAlign: 'center', marginTop: 12 }}>
          {done ? `Target ${thresholdPct}% tercapai` : `Target ${thresholdPct}% · butuh ${need} lagi`}
        </p>
      )}
    </section>
  );
}
