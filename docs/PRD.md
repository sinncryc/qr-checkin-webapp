# QR Check-in Web App (Power Apps Replacement)

## Problem
Panitia event saat ini sudah punya alur registrasi otomatis (MS Forms → Power Automate → QR code unik dikirim ke email peserta), tapi tidak punya cara untuk **check-in peserta di hari-H** karena perusahaan hanya berlangganan Power Automate Premium, bukan Power Apps. Tanpa aplikasi check-in, panitia di pintu masuk tidak bisa memindai dan memvalidasi QR peserta secara digital terhadap data pendaftar, dan tidak ada visualisasi real-time jumlah peserta yang check-in per track. Event pertama yang akan memakainya berlangsung 7 Oktober, dengan kebutuhan demo yang harus siap hari ini.

## Evidence
- User menyatakan langsung: alur pendaftaran + QR generation sudah berjalan dan terbukti bekerja (MS Forms + Power Automate).
- Constraint lisensi terkonfirmasi oleh user: perusahaan tidak punya akses Power Apps, sehingga rute "native" untuk aplikasi check-in tertutup.
- Belum ada data kuantitatif (jumlah peserta, jumlah track per event, dsb.) — **Assumption, needs validation** via detail lebih lanjut dari user atau sample data export dari Microsoft List.

## Users
Ada 2 role yang memakai aplikasi ini (nama role bisa disesuaikan lagi, ini working title):

- **Primary — Panitia Check-in (Panitia Registrasi)**: Panitia di pintu masuk (~10 orang). Alur: buka link Vercel → Home → pilih sesi **Scanner** → izinkan akses kamera → scan QR peserta → lihat hasil verifikasi (unique code, nama, company, Track) tampil selama 5–7 detik → otomatis siap untuk scan berikutnya tanpa perlu tap manual, supaya antrian tidak macet.
- **Primary — Event Leader**: 1 orang (atau lebih) yang memantau progres acara secara keseluruhan. Alur: buka link → Home → pilih sesi **Dashboard** → lihat rekomendasi "Sudah Bisa Open Gate" / "Belum Bisa Untuk Open Gate" di paling atas (portrait/vertical view karena diakses dari HP) → di bawahnya bar chart horizontal sederhana per Track → di bawahnya lagi ada placeholder untuk QR form tambahan (fitur masa depan, form-nya belum ada saat ini).
- **Secondary (future reuse)**: Panitia event lain di masa depan yang meng-clone/konfigurasi ulang aplikasi ini untuk event mereka sendiri, dengan kolom "constraint" (mis. Track) yang berbeda-beda per event.
- **Not for**: Peserta/pengisi form (mereka tetap memakai alur MS Forms + email QR yang sudah ada); tim yang menangani generation QR/email (sudah diselesaikan oleh Power Automate, di luar scope).

## Hypothesis
We believe **aplikasi web ringan untuk scan QR dan check-in peserta, dengan dataset yang diimpor dari hasil ekspor Microsoft List dan kolom "constraint" yang bisa dikonfigurasi (Track untuk event ini)** will **menggantikan kebutuhan Power Apps untuk proses check-in hari-H** for **panitia pintu masuk event ini dan event-event berikutnya**.
We'll know we're right when **demo end-to-end (upload data → scan QR → tervalidasi → muncul di visualisasi per Track) berhasil dijalankan hari ini, dan aplikasi berhasil dipakai tanpa masalah oleh ~10 panitia pada event 7 Oktober**.

## Success Metrics
| Metric | Target | How measured |
|---|---|---|
| Demo end-to-end berjalan | Selesai hari ini (16 Sep) | Demo langsung: upload data → scan → check-in tercatat → dashboard update |
| Check-in tervalidasi benar | 100% match dengan data hasil ekspor | Uji coba scan terhadap beberapa sample QR (valid, duplikat, tidak terdaftar) |
| Visualisasi by Track akurat | Jumlah check-in per Track sesuai jumlah scan sukses | Bandingkan angka dashboard vs log check-in |
| Dipakai lancar di hari-H | 10 panitia bisa akses & scan bersamaan tanpa error | Observasi langsung 7 Oktober |
| Reusable untuk event lain | Kolom "constraint" bisa diganti tanpa ubah kode | TBD — needs validation via dry-run konfigurasi event kedua |
| Rekomendasi Open Gate akurat | Status berubah tepat saat ketiga Track mencapai ≥70% check-in | Uji dengan data simulasi, bandingkan status yang tampil vs perhitungan manual |
| Hasil scan terbaca jelas & tidak macetkan antrian | Card hasil (unique code, nama, company, Track) tampil 5–7 detik lalu otomatis reset | Timing diuji langsung di HP, observasi kelancaran antrian saat simulasi |

## Scope
**MVP** (untuk demo hari ini & event 7 Oktober)
- Halaman Home dengan 2 pilihan sesi: **Scanner** (Panitia Check-in) dan **Dashboard** (Event Leader) — tanpa login, cukup buka link
- Import dataset peserta dari file hasil ekspor Microsoft List (format TBD — kemungkinan Excel/CSV)
- **Sesi Scanner**: minta izin kamera → scan QR code peserta lewat kamera HP (browser-based) → validasi terhadap dataset, cegah duplikat check-in → tampilkan hasil (unique code, nama, company, Track) selama 5–7 detik lalu otomatis kembali siap scan berikutnya
- **Sesi Dashboard** (portrait/vertical view untuk HP):
  - Baris rekomendasi paling atas: "Sudah Bisa Open Gate" jika ketiga Track sudah ≥70% peserta check-in, atau "Belum Bisa Untuk Open Gate" jika belum
  - Di bawahnya: bar chart horizontal sederhana, satu bar per Track, menunjukkan progres check-in
  - Di bawahnya lagi: area placeholder untuk QR form tambahan — **non-fungsional untuk MVP ini**, disiapkan untuk fitur masa depan
- Bisa diakses dari browser HP oleh ~10 panitia secara bersamaan
- Kolom "constraint" dibuat konfigurabel (bukan hardcode "Track") supaya bisa dipakai ulang untuk event berikutnya dengan kolom berbeda

**Out of scope**
- Generation QR code & pengiriman email ke peserta — sudah ditangani Power Automate/MS Forms, tidak diubah
- Sinkronisasi otomatis real-time antara Microsoft List dan aplikasi — proses tetap manual export (list ditutup H-7 sebelum acara)
- Replacement penuh untuk Power Apps di luar use case check-in (mis. form builder, workflow lain)
- Analitik historis lintas-event atau multi-event dashboard — fokus MVP hanya satu event aktif pada satu waktu
- Manajemen akun/login kompleks untuk panitia — TBD apakah perlu access control sama sekali (lihat Open Questions)
- Form pendaftaran tambahan di balik placeholder QR pada Dashboard Event Leader — hanya reserved UI space di MVP ini, form dan fungsinya adalah pekerjaan masa depan

## Delivery Milestones
<!-- Business outcomes, not engineering tasks. /plan turns each into a plan. -->
<!-- Status: pending | in-progress | complete -->

| # | Milestone | Outcome | Status | Plan |
|---|---|---|---|---|
| 1 | Demo scan & check-in dasar | Panitia bisa upload data, scan QR, dan lihat status tervalidasi/duplikat/tidak terdaftar | in-progress | `docs/PLAN.md` |
| 2 | Visualisasi check-in by constraint column | Dashboard menampilkan jumlah check-in per Track (atau kolom constraint lain) secara real-time | pending | — |
| 3 | Siap pakai multi-panitia di hari-H | Aplikasi diakses ~10 panitia bersamaan dari HP tanpa konflik data, siap untuk 7 Oktober | pending | — |
| 4 | Reusable untuk event berikutnya | Kolom constraint & dataset bisa dikonfigurasi ulang tanpa mengubah kode untuk event baru | pending | — |

## Open Questions
- [x] Online (seperti Vercel, butuh internet di venue) atau offline-first? **Diputuskan: online**, di-deploy ke Vercel (Pro) seperti alur sebelumnya.
- [ ] Format persis file hasil ekspor Microsoft List (CSV/Excel) dan skema kolomnya (nama kolom untuk ID unik/QR value, nama, track, dst.)?
- [ ] Apakah panitia perlu login/otentikasi, atau cukup akses via link/HP tanpa akun (mengingat hanya ~10 orang terpercaya)?
- [ ] Bagaimana penanganan race condition jika 2 panitia scan QR yang sama nyaris bersamaan (di 2 pintu track berbeda, misalnya)?
- [ ] Bagaimana bentuk konfigurasi "constraint column" untuk event berikutnya — apakah lewat UI setting, atau re-upload dataset dengan skema baru sudah cukup?
- [ ] Bentuk ekspor hasil check-in yang diminta ("dalam bentuk apapun") — CSV? Excel? Perlu kolom apa saja?
- [ ] Threshold 70% untuk rekomendasi Open Gate — apakah tetap hardcode 70% atau perlu dibuat konfigurabel per event (sama seperti kolom constraint)?
- [ ] Nama field "company" — apakah ini kolom terpisah dari dataset (di luar nama, QR value, dan Track), atau bagian dari data yang sama yang diekspor dari Microsoft List?
- [ ] Fallback kalau user (panitia) menolak izin akses kamera di browser HP — perlu pesan error yang jelas + cara retry?

## Risks
| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| Timeline sangat ketat (demo hari ini, event 3 minggu lagi) | High | High | Potong scope MVP seketat mungkin, tunda fitur konfigurasi lanjutan setelah demo pertama jalan |
| Data List berubah setelah H-7 (peserta susulan) | Medium | Medium | Perlu proses re-export/re-upload manual yang jelas dikomunikasikan ke panitia |
| Koneksi internet tidak stabil di venue (arsitektur online dipilih) | Medium | High | Pastikan venue punya wifi/hotspot memadai; pertimbangkan fallback antrian lokal di browser jika request gagal sesaat |
| Duplikat/konflik check-in saat banyak panitia scan bersamaan | Medium | Medium | Perlu desain penanganan duplikat & concurrency di tahap /plan |
| Kolom "constraint" digeneralisasi terlalu dini/kurang matang untuk event pertama | Low | Medium | Fokuskan MVP ke kebutuhan event ini dulu, desain reusable secukupnya tanpa over-engineering |

---
*Status: DRAFT — requirements only. Implementation planning pending via /plan.*
