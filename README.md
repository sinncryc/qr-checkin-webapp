# QR Check-in Web App

Aplikasi check-in peserta event via QR code, pengganti Power Apps (perusahaan hanya
berlangganan Power Automate Premium, bukan Power Apps).

## Fitur
- **Home** (`/`) — pilih sesi: Scanner (Panitia Check-in) atau Dashboard (Event Leader)
- **Setup** (`/upload`) — upload hasil ekspor Microsoft List (.xlsx/.csv), mapping kolom
  (QR value / nama / company / constraint, mis. Track). **Hanya lewat login admin** — diakses
  dari halaman `/admin`, tidak ada link publik di beranda
- **Scanner** (`/scan`) — scan QR lewat kamera HP, hasil (unique code, nama, company, Track)
  tampil 5-7 detik lalu otomatis siap scan berikutnya
- **Dashboard** (`/dashboard`) — portrait view: rekomendasi Open Gate (≥70% check-in di semua
  Track), bar chart per Track, placeholder untuk form tambahan (fitur masa depan)
- **Admin** (`/admin`) — login password: setup/import data peserta, ubah threshold Open Gate,
  export hasil check-in ke CSV
- **Klaim E-Voucher** (`/voucher`, untuk tablet landscape) — scan QR → cek data (nama, perusahaan,
  jabatan, posisi, track) → ketik kode voucher 2x → peserta tanda tangan di layar → simpan.
  Satu peserta satu klaim dan satu kode hanya bisa dipakai sekali (dijaga database). Nama panitia
  diisi sekali per tablet. Export di `/admin`: **Rekap Excel** (sheet Rekap Klaim, Belum Klaim,
  Ringkasan per Track) dan **Tanda Terima** (`/admin/receipts`, satu halaman A4 per peserta →
  tombol Simpan PDF). Jabatan, posisi, email, dan WhatsApp dibaca otomatis dari kolom file import
  (mis. `JobLevel`, `Function/Department`, `Email`, `WhatsApp`).

## Setup

### 1. Provision database (WAJIB, dilakukan manual)
Aplikasi ini butuh Postgres. Cara tercepat karena sudah pakai Vercel:
1. Buka project ini di [Vercel Dashboard](https://vercel.com/dashboard)
2. Storage → Create Database → Postgres
3. Vercel otomatis inject `POSTGRES_URL` dkk ke environment variables project ini

Untuk development lokal, copy `.env.example` ke `.env.local` dan isi `POSTGRES_URL` dengan
connection string dari Vercel (Storage → your DB → `.env.local` tab → copy).

### 1b. Set password admin (WAJIB untuk export CSV)
Isi `ADMIN_PASSWORD` di `.env.local` untuk lokal, dan tambahkan variable yang sama di
Vercel → Settings → Environment Variables untuk production (lalu redeploy). Kalau kosong,
halaman `/admin` terkunci — import data peserta dan export CSV tidak bisa diakses sama sekali.

### 2. Install & jalankan lokal
```bash
npm install
npm run dev
```
Buka http://localhost:3000

### 3. Deploy ke Vercel
```bash
npx vercel --prod
```
(atau hubungkan repo Git ke project Vercel Anda untuk auto-deploy)

## Alur pemakaian di hari-H
1. Sebelum acara: buka `/admin`, login, klik **Buka Setup Peserta**, upload file peserta,
   mapping kolom, klik Import
2. Panitia buka `/scan` di HP masing-masing, izinkan akses kamera, mulai scan
3. Event Leader buka `/dashboard` di HP untuk memantau progres check-in per Track

## Catatan
- Kolom "constraint" (Track) dibuat konfigurabel lewat halaman Upload, bukan hardcode -
  aplikasi ini bisa dipakai ulang untuk event lain dengan mapping kolom yang berbeda.
- Threshold Open Gate default 70%, bisa diubah lewat halaman `/admin` (butuh `ADMIN_PASSWORD`).
  Nilai ini tersimpan di `event_config.open_gate_threshold_pct` dan tetap bertahan saat data
  peserta di-import ulang.
- Placeholder QR di Dashboard belum fungsional - disiapkan untuk fitur form tambahan di masa
  depan (lihat System Design doc).

## Update — UI refresh & data dummy (17 Sep 2026)

**Data dummy:** `data/dummy_participants.csv` berisi 10 peserta dengan kolom persis seperti Microsoft List
(`UniqueCode … CheckInDevice`). Kode berformat `KMF-XXXXXXXX` (8 karakter hex huruf besar). 9 peserta
berstatus `Confirmed` (Track 1: 4, Track 2: 3, Track 3: 2) dan 1 peserta `Waiting List` untuk menguji filter.
Buat QR dari isi kolom `UniqueCode` apa adanya (contoh: `KMF-D8FB4F38`).

**Perubahan tampilan:**
- Design system baru: navy `#1E3A8A` + oranye `#EA580C`, font Inter, ikon SVG (tanpa emoji), fokus keyboard terlihat, zoom tidak dikunci, `prefers-reduced-motion` dihormati.
- **Scanner:** kamera layar penuh gelap dengan bingkai bidik, hasil scan layar penuh berwarna (hijau/kuning/merah) + bar hitung mundur 6 detik, getar HP, input kode manual sebagai cadangan, penghitung scan per sesi, dan nama perangkat (`?device=Gate-A` di URL untuk memberi nama).
- **Dashboard:** status Live/Offline, banner Open Gate yang menyebut Track mana yang belum mencapai target, 3 KPI (Hadir / Terdaftar / %), bar per Track dengan garis batas 70% dan info "butuh X lagi", polling berhenti saat layar HP mati.
- **Setup:** 3 langkah, drag & drop, kolom terdeteksi otomatis (`UniqueCode`, `FullName`, `Company/BusinessUnit`, `AssignedTrack`), filter kolom `Status` (default hanya `Confirmed`), pratinjau tabel, dan peringatan bahwa import mengganti semua data.

**Perubahan data:** kolom `checked_in_device` ditambahkan otomatis (`ALTER TABLE … ADD COLUMN IF NOT EXISTS`), dan kode disimpan serta dicocokkan dalam huruf besar.
