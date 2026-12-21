# Scanify 2.0

Aplikasi web berbahasa Indonesia untuk menyimpan foto catatan kuliah, bekerja sama dalam kelas, dan menyusun halaman menjadi PDF. Frontend menggunakan JavaScript dan Vite. Supabase menyediakan autentikasi, PostgreSQL, Realtime, dan penyimpanan berkas privat.

[Demo yang berjalan di Netlify](https://scanify-ruang-catatan.netlify.app/)

## Struktur kode

| Bagian | Lokasi |
| --- | --- |
| Titik masuk HTML | [index.html](index.html) |
| Navigasi, formulir, dan aksi pengguna | [src/main.js](src/main.js) |
| Tampilan dan gaya | [src/views.js](src/views.js), [src/styles.css](src/styles.css) |
| Editor gambar, filter, dan kompresi | [src/editor.js](src/editor.js), [src/image.js](src/image.js) |
| Integrasi login, database, dan penyimpanan | [src/services/](src/services/) |
| Skema database dan aturan akses per baris | [supabase/migrations/](supabase/migrations/) |
| Fungsi server untuk mengunggah dan membersihkan unggahan gagal | [supabase/functions/scanify/index.ts](supabase/functions/scanify/index.ts) |
| Pengujian backend dan browser | [tests/](tests/) |

## Menjalankan frontend dengan Supabase online

Gunakan Node.js 24. Salin [.env.example](.env.example) menjadi **.env.local** di folder proyek, lalu isi dua pengaturan berikut.

- **VITE_SUPABASE_URL** berisi URL proyek, misalnya **https://project-ref.supabase.co**.
- **VITE_SUPABASE_ANON_KEY** berisi publishable key proyek Supabase. Nilai ini masuk ke bundle browser. Simpan service role key di server.

Jalankan perintah berikut dan buka alamat yang ditampilkan oleh Vite.

    npm ci
    npm run dev

## Menjalankan database dan aplikasi secara lokal

Gunakan Node.js 24, Bash, Docker Compose, dan Deno 2. Di Windows, jalankan perintah dari Git Bash atau WSL.

    npm ci
    npm run setup
    npm run serve

Buka **http://localhost:3000**. Di terminal lain, jalankan **npm run seed** untuk membuat kelas contoh dan dua akun uji lokal. Kredensial lokal dibuat secara acak dan disimpan di **.env.demo**. Alur konfirmasi dan pemulihan kata sandi lokal memakai **Kotak masuk pengujian**.

Jalankan **npm test** untuk tes integrasi lokal. Setelah data contoh tersedia, jalankan **npm run test:browser** untuk pengujian browser dengan Chromium. Atur **CHROMIUM_PATH** bila lokasinya berbeda dari lokasi bawaan di skrip.

## Deploy ke Netlify

1. Untuk proyek Supabase baru, tautkan CLI dengan **supabase link --project-ref PROJECT_REF**, lalu jalankan **supabase db push** dan **supabase functions deploy scanify**. Proyek yang sudah memuat migrasi Scanify dapat dipakai kembali.
2. Impor repo ke Netlify. [netlify.toml](netlify.toml) menggunakan Node.js 24, **npm run build**, dan folder **dist**.
3. Isi **VITE_SUPABASE_URL** dan **VITE_SUPABASE_ANON_KEY** di pengaturan lingkungan build Netlify. Jalankan deployment setelah pengaturan disimpan.
4. Konfigurasi bawaan Netlify memakai akun uji yang sudah dibuat. Untuk mengaktifkan pendaftaran dan pemulihan via email, siapkan Site URL, daftar redirect, SMTP, serta [template email](supabase/templates/) di Supabase Auth. Kemudian ubah **VITE_HOSTED_TRIAL** menjadi **false** di **netlify.toml**.

## Menguji demo online

Masuk sebagai **Rani** untuk membuka mata kuliah pribadi dan mengelola kelas. Di jendela Incognito, masuk sebagai **Bima** untuk menguji catatan bersama dan akses anggota. Buka **Praktikum Multimedia → Model warna → Model Warna RGB** untuk mencoba komentar dan melihat perubahan langsung. Proyek contoh tersedia di **PDF Studio**.

## Dokumentasi

- [Diagram dan relasi database](docs/ERD.md)
- [API dan modul aplikasi](docs/API.md)
- [Skenario pengujian](docs/PENGUJIAN.md)

Scanify dapat mengimpor dan mengekspor data pribadi melalui JSON. Untuk cadangan lingkungan, buat snapshot database dan penyimpanan berkas dari waktu yang sama.
