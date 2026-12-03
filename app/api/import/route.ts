import { NextRequest, NextResponse } from 'next/server';
import { sql } from '@vercel/postgres';
import { withJsonErrors } from '@/lib/api';
import { isAdmin } from '@/lib/auth';
import { ensureSchema, updateConfig } from '@/lib/db';

// Safety margin for very large files; a normal import takes one or two seconds.
export const maxDuration = 60;

type ImportBody = {
  mapping: {
    qrColumn: string;
    nameColumn: string;
    companyColumn: string;
    constraintColumn: string; // optional: '' = no group column
    constraintLabel: string;
  };
  rows: Record<string, any>[];
};

type Prepared = {
  qr_value: string;
  name: string | null;
  company: string | null;
  constraint_value: string | null;
  raw_data: Record<string, any>;
};

const text = (v: unknown) => (v === undefined || v === null || String(v).trim() === '' ? null : String(v).trim());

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

  // Prepare every row in memory. A code that appears twice keeps its LAST row,
  // the same result as upserting the rows one by one.
  const byCode = new Map<string, Prepared>();
  let skipped = 0;
  for (const row of rows) {
    const code = text(row[mapping.qrColumn])?.toUpperCase();
    if (!code) { skipped++; continue; }
    byCode.set(code, {
      qr_value: code,
      name: mapping.nameColumn ? text(row[mapping.nameColumn]) : null,
      company: mapping.companyColumn ? text(row[mapping.companyColumn]) : null,
      constraint_value: mapping.constraintColumn ? text(row[mapping.constraintColumn]) : null,
      raw_data: row,
    });
  }
  const duplicates = rows.length - skipped - byCode.size;
  const codes = Array.from(byCode.keys());

  let added = 0;
  if (codes.length) {
    // One statement for the whole file instead of one round trip per row (583 rows used to time out).
    // ON CONFLICT never touches checked_in_* columns, so re-importing keeps existing check-ins.
    const { rows: result } = await sql.query<{ inserted: boolean }>(
      `INSERT INTO participants (qr_value, name, company, constraint_value, raw_data)
       SELECT qr_value, name, company, constraint_value, raw_data
       FROM jsonb_to_recordset($1::jsonb)
         AS x(qr_value text, name text, company text, constraint_value text, raw_data jsonb)
       ON CONFLICT (qr_value) DO UPDATE SET
         name = EXCLUDED.name,
         company = EXCLUDED.company,
         constraint_value = EXCLUDED.constraint_value,
         raw_data = EXCLUDED.raw_data
       RETURNING (xmax = 0) AS inserted;`,
      [JSON.stringify(Array.from(byCode.values()))],
    );
    added = result.filter((r) => r.inserted).length;
  }
  const existing = codes.length - added + duplicates;

  // Old participants absent from this file are KEPT; the admin decides on the Setup page
  // whether to delete them (POST /api/admin/prune).
  const { rows: missing } = await sql.query(
    `SELECT qr_value, name, constraint_value, checked_in_at FROM participants
     WHERE qr_value <> ALL($1::text[])
     ORDER BY constraint_value, name;`,
    [codes],
  );

  // Only the column mapping changes; event settings (name, Open Gate, check-out, ...) are kept.
  await updateConfig(
    'constraint_label = $1, qr_column_name = $2, name_column_name = $3, company_column_name = $4, constraint_column_name = $5, columns = $6',
    [mapping.constraintLabel || 'Track', mapping.qrColumn, mapping.nameColumn || null, mapping.companyColumn || null,
      mapping.constraintColumn || null, JSON.stringify(Object.keys(rows[0]))],
  );

  return NextResponse.json({ imported: codes.length, added, existing, skipped, total: rows.length, missing });
}

export const POST = withJsonErrors(handlePOST);
