'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import { IconArrowLeft, IconCheck, IconFile, IconUpload, IconX } from '../components/Icons';

type Row = Record<string, any>;
type Missing = { qr_value: string; name: string | null; constraint_value: string | null; checked_in_at: string | null };
type MappingKey = 'qrColumn' | 'nameColumn' | 'companyColumn' | 'constraintColumn';

// Header names from the KM FEST Microsoft List, used to pre-fill the mapping.
const AUTO_DETECT: Record<MappingKey, string[]> = {
  qrColumn: ['uniquecode', 'unique code', 'kode', 'qr', 'qr_value', 'code'],
  nameColumn: ['fullname', 'full name', 'nama', 'name'],
  companyColumn: ['company/businessunit', 'company', 'businessunit', 'perusahaan'],
  constraintColumn: ['assignedtrack', 'track', 'assigned track'],
};
const STATUS_CANDIDATES = ['status', 'participantstatus'];
const DEFAULT_INCLUDED_STATUS = ['confirmed'];

const norm = (s: string) => s.trim().toLowerCase();
function detect(headers: string[], candidates: string[]) {
  return headers.find((h) => candidates.includes(norm(h))) ?? '';
}

export default function UploadPage() {
  const [rows, setRows] = useState<Row[]>([]);
  const [headers, setHeaders] = useState<string[]>([]);
  const [fileName, setFileName] = useState('');
  const [mapping, setMapping] = useState<Record<MappingKey, string>>({
    qrColumn: '', nameColumn: '', companyColumn: '', constraintColumn: '',
  });
  const [autoFilled, setAutoFilled] = useState<Set<MappingKey>>(new Set());
  const [constraintLabel, setConstraintLabel] = useState('Track');
  const [statusColumn, setStatusColumn] = useState('');
  const [includedStatus, setIncludedStatus] = useState<Set<string>>(new Set());
  const [drag, setDrag] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: 'success' | 'danger' | 'info'; text: string } | null>(null);
  const [missing, setMissing] = useState<Missing[]>([]);
  const [pruneSel, setPruneSel] = useState<Set<string>>(new Set());

  function loadFile(file: File) {
    setMessage(null);
    setFileName(file.name);
    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const wb = XLSX.read(evt.target?.result, { type: 'array' });
        const sheet = wb.Sheets[wb.SheetNames[0]];
        const json: Row[] = XLSX.utils.sheet_to_json(sheet, { defval: '', raw: false });
        if (json.length === 0) {
          setRows([]); setHeaders([]);
          setMessage({ kind: 'danger', text: 'File kosong atau tidak ada baris data.' });
          return;
        }
        // Trim header names (Microsoft List exports sometimes include stray spaces).
        const cleaned = json.map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k.replace(/^\uFEFF/, '').trim(), v])));
        const hs = Object.keys(cleaned[0]);
        setRows(cleaned);
        setHeaders(hs);

        const next = {} as Record<MappingKey, string>;
        const filled = new Set<MappingKey>();
        (Object.keys(AUTO_DETECT) as MappingKey[]).forEach((k) => {
          next[k] = detect(hs, AUTO_DETECT[k]);
          if (next[k]) filled.add(k);
        });
        setMapping(next);
        setAutoFilled(filled);

        const sc = detect(hs, STATUS_CANDIDATES);
        setStatusColumn(sc);
        if (sc) {
          const values = Array.from(new Set(cleaned.map((r) => String(r[sc]).trim()).filter(Boolean)));
          const preferred = values.filter((v) => DEFAULT_INCLUDED_STATUS.includes(norm(v)));
          setIncludedStatus(new Set(preferred.length ? preferred : values));
        } else {
          setIncludedStatus(new Set());
        }
      } catch {
        setMessage({ kind: 'danger', text: 'File tidak bisa dibaca. Pastikan formatnya .xlsx atau .csv.' });
      }
    };
    reader.readAsArrayBuffer(file);
  }

  const statusValues = useMemo(
    () => (statusColumn ? Array.from(new Set(rows.map((r) => String(r[statusColumn]).trim()).filter(Boolean))) : []),
    [rows, statusColumn],
  );

  const isIncluded = (r: Row) => !statusColumn || includedStatus.has(String(r[statusColumn]).trim());
  const selectedRows = useMemo(() => rows.filter(isIncluded), [rows, statusColumn, includedStatus]); // eslint-disable-line react-hooks/exhaustive-deps

  const trackSummary = useMemo(() => {
    if (!mapping.constraintColumn) return [];
    const counts = new Map<string, number>();
    selectedRows.forEach((r) => {
      const key = String(r[mapping.constraintColumn] || '(kosong)');
      counts.set(key, (counts.get(key) ?? 0) + 1);
    });
    return Array.from(counts.entries()).sort(([a], [b]) => a.localeCompare(b));
  }, [selectedRows, mapping.constraintColumn]);

  const step = !rows.length ? 1 : !mapping.qrColumn ? 2 : 3;

  async function handleImport() {
    if (!mapping.qrColumn || selectedRows.length === 0) return;
    setBusy(true);
    setMissing([]);
    setPruneSel(new Set());
    setMessage({ kind: 'info', text: 'Mengimpor data…' });
    try {
      const res = await fetch('/api/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mapping: { ...mapping, constraintLabel }, rows: selectedRows }),
      });
      const text = await res.text();
      let data: any = {};
      try { data = text ? JSON.parse(text) : {}; } catch { /* non-JSON body */ }
      if (!res.ok) throw new Error(data.error || `Import gagal (HTTP ${res.status}). Cek terminal "npm run dev" untuk detailnya.`);
      setMessage({
        kind: 'success',
        text: `Berhasil: ${data.added} peserta baru, ${data.existing} sudah ada (status check-in dipertahankan)${data.skipped ? `, ${data.skipped} dilewati karena kode kosong` : ''}.`,
      });
      setMissing(data.missing ?? []);
    } catch (err: any) {
      setMessage({ kind: 'danger', text: err.message || 'Terjadi kesalahan saat import.' });
    } finally {
      setBusy(false);
    }
  }

  function togglePrune(code: string) {
    setPruneSel((prev) => {
      const next = new Set(prev);
      if (next.has(code)) next.delete(code);
      else next.add(code);
      return next;
    });
  }

  async function handlePrune() {
    const codes = Array.from(pruneSel);
    if (!codes.length || !window.confirm(`Hapus ${codes.length} peserta beserta status check-in-nya?`)) return;
    setBusy(true);
    try {
      const res = await fetch('/api/admin/prune', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ codes }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `Hapus gagal (HTTP ${res.status}).`);
      setMissing((m) => m.filter((p) => !pruneSel.has(p.qr_value)));
      setPruneSel(new Set());
      setMessage({ kind: 'success', text: `${data.deleted} peserta dihapus.` });
    } catch (err: any) {
      setMessage({ kind: 'danger', text: err.message || 'Gagal menghapus peserta.' });
    } finally {
      setBusy(false);
    }
  }

  function toggleStatus(v: string) {
    setIncludedStatus((prev) => {
      const next = new Set(prev);
      if (next.has(v)) next.delete(v);
      else next.add(v);
      return next;
    });
  }

  const previewCols = [mapping.qrColumn, mapping.nameColumn, mapping.companyColumn, mapping.constraintColumn, statusColumn]
    .filter(Boolean);

  return (
    <main className="page page-wide">
      <header className="topbar">
        <Link href="/admin" className="icon-btn" aria-label="Kembali ke Admin"><IconArrowLeft size={20} /></Link>
        <div className="topbar-text">
          <h1 className="topbar-title">Setup Data Peserta</h1>
          <p className="topbar-sub">Upload hasil ekspor Microsoft List</p>
        </div>
      </header>

      <ol className="steps" aria-label="Langkah" style={{ listStyle: 'none', padding: 0, margin: 0 }}>
        {['Upload file', 'Cocokkan kolom', 'Import'].map((label, i) => (
          <li key={label} className={`step ${step > i + 1 ? 'done' : step === i + 1 ? 'active' : ''}`}>
            {i + 1}. {label}
          </li>
        ))}
      </ol>

      {/* Step 1 — file */}
      <section className="card">
        <h2 className="card-title">1. Upload file</h2>
        <p className="card-sub" style={{ marginBottom: 14 }}>Format .xlsx atau .csv. Baris pertama harus berisi nama kolom.</p>
        {fileName && rows.length > 0 ? (
          <div className="file-chip">
            <IconFile size={22} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <b style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{fileName}</b>
              <span className="card-sub tnum">{rows.length} baris · {headers.length} kolom</span>
            </div>
            <button
              className="icon-btn"
              aria-label="Ganti file"
              onClick={() => { setRows([]); setHeaders([]); setFileName(''); setMessage(null); }}
            >
              <IconX size={18} />
            </button>
          </div>
        ) : (
          <label
            className={`dropzone${drag ? ' drag' : ''}`}
            onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
            onDragLeave={() => setDrag(false)}
            onDrop={(e) => { e.preventDefault(); setDrag(false); const f = e.dataTransfer.files?.[0]; if (f) loadFile(f); }}
            style={{ position: 'relative' }}
          >
            <span className="dropzone-icon"><IconUpload size={26} /></span>
            <span style={{ fontWeight: 700 }}>Pilih file atau seret ke sini</span>
            <span className="card-sub">.xlsx · .xls · .csv</span>
            <input
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={(e) => { const f = e.target.files?.[0]; if (f) loadFile(f); }}
            />
          </label>
        )}
      </section>

      {/* Step 2 — mapping */}
      {headers.length > 0 && (
        <section className="card">
          <h2 className="card-title">2. Cocokkan kolom</h2>
          <p className="card-sub">Kolom sudah diisi otomatis bila namanya dikenali. Periksa kembali sebelum import.</p>

          <div className="map-grid">
            <MapSelect id="qr" label="Kode unik (isi QR)" required hint="Wajib. Contoh isi: KMF-26C9FE4C"
              value={mapping.qrColumn} auto={autoFilled.has('qrColumn')} headers={headers}
              onChange={(v) => setMapping({ ...mapping, qrColumn: v })} />
            <MapSelect id="name" label="Nama peserta" value={mapping.nameColumn} auto={autoFilled.has('nameColumn')}
              headers={headers} onChange={(v) => setMapping({ ...mapping, nameColumn: v })} />
            <MapSelect id="company" label="Company / Business Unit" value={mapping.companyColumn}
              auto={autoFilled.has('companyColumn')} headers={headers}
              onChange={(v) => setMapping({ ...mapping, companyColumn: v })} />
            <MapSelect id="track" label="Kolom pengelompokan (opsional)"
              hint="Misalnya Track / Sesi / Kelas. Kosongkan bila tidak ada: dashboard menampilkan total saja."
              value={mapping.constraintColumn} auto={autoFilled.has('constraintColumn')} headers={headers}
              onChange={(v) => setMapping({ ...mapping, constraintColumn: v })} />

            {mapping.constraintColumn && (
              <div className="field">
                <label className="field-label" htmlFor="label">Nama kelompok di Dashboard</label>
                <input id="label" className="input" value={constraintLabel} onChange={(e) => setConstraintLabel(e.target.value)} />
              </div>
            )}

            {statusColumn && statusValues.length > 0 && (
              <fieldset className="field" style={{ border: 0, padding: 0, margin: 0 }}>
                <legend className="field-label" style={{ marginBottom: 6 }}>Status yang diimpor</legend>
                <p className="field-hint" style={{ marginBottom: 8 }}>
                  Dari kolom “{statusColumn}”. Peserta waiting list sebaiknya tidak ikut dihitung.
                </p>
                <div className="check-list">
                  {statusValues.map((v) => (
                    <label key={v} className="check">
                      <input type="checkbox" checked={includedStatus.has(v)} onChange={() => toggleStatus(v)} />
                      {v}
                      <span className="card-sub tnum">
                        ({rows.filter((r) => String(r[statusColumn]).trim() === v).length})
                      </span>
                    </label>
                  ))}
                </div>
              </fieldset>
            )}
          </div>
        </section>
      )}

      {/* Step 3 — preview & import */}
      {headers.length > 0 && mapping.qrColumn && (
        <section className="card">
          <h2 className="card-title">3. Periksa & import</h2>
          <p className="card-sub tnum">
            {selectedRows.length} dari {rows.length} baris akan diimpor
            {trackSummary.length > 0 && ` · ${trackSummary.map(([k, n]) => `${k}: ${n}`).join(' · ')}`}
          </p>

          <div className="alert alert-info" style={{ marginTop: 14 }}>
            <span>
              Kode yang sudah ada tidak akan dobel dan <b>status check-in-nya tetap</b>. Peserta lama yang
              tidak ada di file ini akan ditampilkan setelah import — kamu pilih dipertahankan atau dihapus.
            </span>
          </div>

          <button
            className="btn btn-primary"
            style={{ marginTop: 14 }}
            disabled={busy || selectedRows.length === 0}
            onClick={handleImport}
          >
            {busy ? 'Mengimpor…' : `Import ${selectedRows.length} peserta`}
          </button>

          <div className="table-wrap" style={{ marginTop: 16 }}>
            <table className="table">
              <thead>
                <tr>{previewCols.map((c) => <th key={c} scope="col">{c}</th>)}</tr>
              </thead>
              <tbody>
                {rows.slice(0, 8).map((r, i) => (
                  <tr key={i} className={isIncluded(r) ? '' : 'excluded'}>
                    {previewCols.map((c) => <td key={c}>{String(r[c] ?? '')}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
            {rows.length > 8 && (
              <p className="card-sub" style={{ padding: '10px 12px' }}>+{rows.length - 8} baris lainnya</p>
            )}
          </div>
        </section>
      )}

      {message && (
        <div className={`alert alert-${message.kind}`} role={message.kind === 'danger' ? 'alert' : 'status'}>
          {message.kind === 'success' ? <IconCheck size={18} /> : message.kind === 'danger' ? <IconX size={18} /> : null}
          <span>{message.text}</span>
        </div>
      )}
      {missing.length > 0 && (
        <section className="card">
          <h2 className="card-title">{missing.length} peserta lama tidak ada di file ini</h2>
          <p className="card-sub" style={{ margin: '4px 0 14px' }}>
            Saat ini <b>tetap dipertahankan</b> beserta status check-in-nya. Centang yang ingin dihapus.
          </p>
          <div className="check-list" style={{ flexDirection: 'column', alignItems: 'stretch' }}>
            <label className="check">
              <input
                type="checkbox"
                checked={pruneSel.size === missing.length}
                onChange={(e) => setPruneSel(new Set(e.target.checked ? missing.map((p) => p.qr_value) : []))}
              />
              <b>Pilih semua</b>
            </label>
            {missing.map((p) => (
              <label key={p.qr_value} className="check">
                <input type="checkbox" checked={pruneSel.has(p.qr_value)} onChange={() => togglePrune(p.qr_value)} />
                <span style={{ flex: 1, minWidth: 0 }}>
                  {p.name || p.qr_value}
                  <span className="card-sub tnum">
                    {' '}· {p.constraint_value || '—'} · {p.qr_value}{p.checked_in_at ? ' · sudah check-in' : ''}
                  </span>
                </span>
              </label>
            ))}
          </div>
          <button
            className="btn btn-danger"
            style={{ marginTop: 14 }}
            disabled={busy || pruneSel.size === 0}
            onClick={handlePrune}
          >
            {pruneSel.size ? `Hapus ${pruneSel.size} peserta` : 'Pilih peserta yang ingin dihapus'}
          </button>
        </section>
      )}

      {message?.kind === 'success' && (
        <Link href="/dashboard" className="btn btn-ghost">Buka Dashboard</Link>
      )}
    </main>
  );
}

function MapSelect({
  id, label, hint, required, value, auto, headers, onChange,
}: {
  id: string; label: string; hint?: string; required?: boolean; value: string; auto: boolean;
  headers: string[]; onChange: (v: string) => void;
}) {
  return (
    <div className="field">
      <label className="field-label" htmlFor={`map-${id}`}>
        {label}{required && <span style={{ color: 'var(--danger)' }}> *</span>}
        {auto && value && <span className="auto-tag">terdeteksi otomatis</span>}
      </label>
      <select id={`map-${id}`} className="select" value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">— tidak dipakai —</option>
        {headers.map((h) => <option key={h} value={h}>{h}</option>)}
      </select>
      {hint && <span className="field-hint">{hint}</span>}
    </div>
  );
}
