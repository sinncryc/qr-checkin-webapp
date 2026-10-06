import * as XLSX from 'xlsx';

export type ExportRow = {
  raw_data: Record<string, unknown> | null;
  checked_in_at: string | Date | null;
  checked_in_device: string | null;
  checked_in_staff: string | null;
  checked_out_at: string | Date | null;
  checkout_staff: string | null;
  checkout_device: string | null;
};

const DATE_FMT = 'm/d/yy h:mm'; // same as the Microsoft List export
// Filled by the app. The first three already exist in the List export and get overwritten in place;
// the rest are appended after the original columns.
const APP_COLUMNS = ['CheckInStatus', 'CheckInTime', 'CheckInDevice', 'CheckInOfficer',
  'CheckOutTime', 'CheckOutOfficer', 'CheckOutDevice'];

/** Excel date serial in WIB (UTC+7), independent of the server's timezone. */
const wibSerial = (t: string | Date) => (new Date(t).getTime() + 7 * 3600e3) / 86400e3 + 25569;

/** One sheet: the imported file's columns in their original order, plus the check-in/out columns. */
export function buildCheckinWorkbook(columns: string[] | null, rows: ExportRow[]): XLSX.WorkBook {
  const base = columns?.length ? columns : Array.from(new Set(rows.flatMap((r) => Object.keys(r.raw_data ?? {}))));
  const header = [...base, ...APP_COLUMNS.filter((c) => !base.includes(c))];
  const dateCols = ['CheckInTime', 'CheckOutTime'].map((c) => header.indexOf(c));

  const data = rows.map((r) => {
    const app: Record<string, unknown> = {
      CheckInStatus: r.checked_in_at ? 'Checked In' : 'Not Checked In',
      CheckInTime: r.checked_in_at ? wibSerial(r.checked_in_at) : '',
      CheckInDevice: r.checked_in_device ?? '',
      CheckInOfficer: r.checked_in_staff ?? '',
      CheckOutTime: r.checked_out_at ? wibSerial(r.checked_out_at) : '',
      CheckOutOfficer: r.checkout_staff ?? '',
      CheckOutDevice: r.checkout_device ?? '',
    };
    return header.map((h) => (h in app ? app[h] : r.raw_data?.[h] ?? ''));
  });

  const ws = XLSX.utils.aoa_to_sheet([header, ...data]);
  data.forEach((row, i) => dateCols.forEach((c) => {
    if (typeof row[c] === 'number') ws[XLSX.utils.encode_cell({ r: i + 1, c })].z = DATE_FMT;
  }));
  ws['!autofilter'] = { ref: ws['!ref'] as string };
  ws['!cols'] = header.map((h) => ({ wch: Math.max(12, h.length + 2) }));

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Sheet1');
  return wb;
}
