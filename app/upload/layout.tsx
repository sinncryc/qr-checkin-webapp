import { redirect } from 'next/navigation';
import { isAdmin } from '@/lib/auth';

// Setup peserta hanya lewat login admin — /upload menghapus & mengganti seluruh data peserta.
export const dynamic = 'force-dynamic';

export default function UploadLayout({ children }: { children: React.ReactNode }) {
  if (!isAdmin()) redirect('/admin');
  return <>{children}</>;
}
