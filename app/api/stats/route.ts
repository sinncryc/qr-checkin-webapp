import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';
import { sql } from '@vercel/postgres';
import { withJsonErrors } from '@/lib/api';
import { ensureSchema, getSettings } from '@/lib/db';

async function handleGET() {
  await ensureSchema();

  const s = await getSettings();
  const thresholdPct = s.thresholdPct;

  const { rows } = await sql<{ constraint_value: string | null; checked_in: string; total: string }>`
    SELECT
      constraint_value,
      count(*) FILTER (WHERE checked_in_at IS NOT NULL) AS checked_in,
      count(*) AS total
    FROM participants
    GROUP BY constraint_value
    ORDER BY constraint_value;
  `;

  const tracks = rows.map((r) => {
    const checkedIn = Number(r.checked_in);
    const total = Number(r.total);
    const pct = total > 0 ? Math.round((checkedIn / total) * 100) : 0;
    return {
      label: r.constraint_value || '(tanpa label)',
      checkedIn,
      total,
      pct,
    };
  });

  const { rows: last } = await sql<{ last_checkin: string | null }>`
    SELECT max(checked_in_at) AS last_checkin FROM participants;
  `;

  const totalCheckedIn = tracks.reduce((sum, t) => sum + t.checkedIn, 0);
  const totalParticipants = tracks.reduce((sum, t) => sum + t.total, 0);

  const canOpenGate =
    tracks.length > 0 && tracks.every((t) => t.total === 0 || t.pct >= thresholdPct);

  return NextResponse.json({
    tracks,
    canOpenGate,
    thresholdPct,
    constraintLabel: s.groupLabel,
    grouped: s.grouped,
    gateEnabled: s.gateEnabled,
    eventName: s.eventName,
    totalCheckedIn,
    totalParticipants,
    lastCheckIn: last[0]?.last_checkin ?? null,
    serverTime: new Date().toISOString(),
  });
}

export const GET = withJsonErrors(handleGET);
