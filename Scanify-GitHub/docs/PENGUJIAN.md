# Skenario pengujian

| Skenario | Hasil yang diharapkan |
|---|---|
| Pendaftaran email baru | Sesi aktif setelah konfirmasi. Profil dan preferensi tersedia. |
| Lupa kata sandi | Tautan email membuka formulir kata sandi baru. |
| Pengguna di luar kelas meminta data | Kelas, catatan, komentar, dan berkas privat tidak dapat diakses. |
| Pengguna mencoba membuat dirinya admin | RLS dan RPC menolak. |
| Dua permintaan menukar undangan untuk akun yang sama | Satu keanggotaan dibuat dan satu penggunaan tercatat. |
| Anggota diturunkan menjadi pembaca | Pembaca dapat membuka catatan dan tidak dapat menulis komentar. |
| File menyatakan JPEG dengan isi berbeda | Fungsi memeriksa isi dan menolak berkas. |
| Catatan atau proyek berubah saat diedit | Versi usang ditolak. |
| Dua sesi membuka kelas yang sama | Perubahan memicu pemuatan ulang di sesi anggota yang berhak. |
| Pemilik memindahkan kepemilikan kelas | Pemilik baru tercatat dan materi kelas tetap tersedia. |
| Cadangan diimpor dua kali | Entitas yang sudah terpetakan dipakai kembali. |

Jalankan **npm test** untuk integrasi API dan **npm run test:browser** untuk alur antarmuka.
