import { NextRequest, NextResponse } from 'next/server';
import { sql } from '@vercel/postgres';
import { withJsonErrors } from '@/lib/api';
import { isAdmin } from '@/lib/auth';
import { ensureSchema, getEventConfig } from '@/lib/db';

type ImportBody = {
  mapping: {
    qrColumn: string;
    nameColumn: string;
    companyColumn: string;
    constraintColumn: string;
    constraintLabel: string;
  };
  rows: Record<string, any>[];
};

async function handlePOST(req: NextRequest) {
  // Import menghapus seluruh data peserta — admin only, sama seperti halaman /upload-nya.
  if (!isAdmin()) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  await ensureSchema();

  let body: ImportBody;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const { mapping, rows } = body;
  if (!mapping?.qrColumn || !Array.isArray(rows) || rows.length === 0) {
    return NextResponse.json(
      { error: 'mapping.qrColumn and a non-empty rows array are required' },
      { status: 400 }
    );
  }

  // MVP: one event dataset at a time. Wipe and reload on every import.
  await sql`TRUNCATE TABLE participants;`;

  let imported = 0;
  let skipped = 0;

  for (const row of rows) {
    const qrValue = row[mapping.qrColumn];
    if (qrValue === undefined || qrValue === null || String(qrValue).trim() === '') {
      skipped++;
      continue;
    }
    const name = mapping.nameColumn ? row[mapping.nameColumn] ?? null : null;
    const company = mapping.companyColumn ? row[mapping.companyColumn] ?? null : null;
    const constraintValue = mapping.constraintColumn ? row[mapping.constraintColumn] ?? null : null;

    try {
      await sql`
        INSERT INTO participants (qr_value, name, company, constraint_value, raw_data)
        VALUES (${String(qrValue).trim().toUpperCase()}, ${name}, ${company}, ${constraintValue}, ${JSON.stringify(row)})
        ON CONFLICT (qr_value) DO UPDATE SET
          name = EXCLUDED.name,
          company = EXCLUDED.company,
          constraint_value = EXCLUDED.constraint_value,
          raw_data = EXCLUDED.raw_data;
      `;
      imported++;
    } catch (err) {
      skipped++;
    }
  }

  // Carry the admin-set Open Gate threshold across re-imports instead of resetting it to 70.
  const previous = await getEventConfig();

  await sql`DELETE FROM event_config;`;
  await sql`
    INSERT INTO event_config (
      constraint_label, qr_column_name, name_column_name, company_column_name,
      constraint_column_name, open_gate_threshold_pct
    ) VALUES (
      ${mapping.constraintLabel || 'Track'},
      ${mapping.qrColumn},
      ${mapping.nameColumn || null},
      ${mapping.companyColumn || null},
      ${mapping.constraintColumn || null},
      ${previous?.open_gate_threshold_pct ?? 70}
    );
  `;

  return NextResponse.json({ imported, skipped, total: rows.length });
}

export const POST = withJsonErrors(handlePOST);
