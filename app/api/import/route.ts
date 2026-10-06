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
  // Admin only, sama seperti halaman /upload-nya.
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

  let added = 0;
  let existing = 0;
  let skipped = 0;
  const codes: string[] = []; // qr_value list from this import

  for (const row of rows) {
    const qrValue = row[mapping.qrColumn];
    if (qrValue === undefined || qrValue === null || String(qrValue).trim() === '') {
      skipped++;
      continue;
    }
    const code = String(qrValue).trim().toUpperCase();
    const name = mapping.nameColumn ? row[mapping.nameColumn] ?? null : null;
    const company = mapping.companyColumn ? row[mapping.companyColumn] ?? null : null;
    const constraintValue = mapping.constraintColumn ? row[mapping.constraintColumn] ?? null : null;

    try {
      // ON CONFLICT never touches checked_in_at/checked_in_device, so re-importing
      // (e.g. corrected data) keeps existing check-ins for codes that still exist.
      const { rows: r } = await sql<{ inserted: boolean }>`
        INSERT INTO participants (qr_value, name, company, constraint_value, raw_data)
        VALUES (${code}, ${name}, ${company}, ${constraintValue}, ${JSON.stringify(row)})
        ON CONFLICT (qr_value) DO UPDATE SET
          name = EXCLUDED.name,
          company = EXCLUDED.company,
          constraint_value = EXCLUDED.constraint_value,
          raw_data = EXCLUDED.raw_data
        RETURNING (xmax = 0) AS inserted;
      `;
      codes.push(code);
      if (r[0]?.inserted) added++; else existing++;
    } catch (err) {
      skipped++;
    }
  }

  // Old participants absent from this file are KEPT; the admin decides on the Setup page
  // whether to delete them (POST /api/admin/prune).
  // sql.query, not the sql`` tag: the tag's types reject array params.
  const { rows: missing } = await sql.query(
    `SELECT qr_value, name, constraint_value, checked_in_at FROM participants
     WHERE qr_value <> ALL($1::text[])
     ORDER BY constraint_value, name;`,
    [codes],
  );

  // Carry the admin-set Open Gate threshold across re-imports instead of resetting it to 70.
  const previous = await getEventConfig();

  await sql`DELETE FROM event_config;`;
  await sql`
    INSERT INTO event_config (
      constraint_label, qr_column_name, name_column_name, company_column_name,
      constraint_column_name, open_gate_threshold_pct, columns
    ) VALUES (
      ${mapping.constraintLabel || 'Track'},
      ${mapping.qrColumn},
      ${mapping.nameColumn || null},
      ${mapping.companyColumn || null},
      ${mapping.constraintColumn || null},
      ${previous?.open_gate_threshold_pct ?? 70},
      ${JSON.stringify(Object.keys(rows[0]))}
    );
  `;

  return NextResponse.json({ imported: added + existing, added, existing, skipped, total: rows.length, missing });
}

export const POST = withJsonErrors(handlePOST);
