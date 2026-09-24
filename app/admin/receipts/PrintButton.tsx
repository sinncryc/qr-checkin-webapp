'use client';

import { IconFile } from '../../components/Icons';

export default function PrintButton() {
  return (
    <button type="button" className="btn btn-primary" style={{ width: 'auto' }} onClick={() => window.print()}>
      <IconFile size={20} /> Simpan PDF
    </button>
  );
}
