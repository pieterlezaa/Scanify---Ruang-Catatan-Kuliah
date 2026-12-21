# API dan modul

SDK Supabase menyediakan sesi Auth, REST, Storage dan Realtime. Operasi sensitif memakai RPC PostgreSQL. API aplikasi menggunakan sesi pengguna terverifikasi.

| Modul | API utama |
|---|---|
| supabaseClient.js | Konfigurasi publik, REST, pagination, permintaan RPC |
| authService.js | Daftar, konfirmasi, masuk, pemulihan, sesi, ubah kata sandi, hapus akun |
| profileService.js | Profil, unggah avatar, URL bertanda tangan |
| courseService.js dan meetingService.js | CRUD mata kuliah, pencarian dan jadwal pertemuan |
| classroomService.js | create_classroom, set_member_role, transfer_classroom, leave_classroom, delete_classroom, set_cover |
| invitationService.js | make_invite, redeem_invite, revoke_invite |
| noteService.js | update_note, save_note_page, remove_note_page, reorder_note_pages; komentar dan favorit |
| pdfService.js | save_pdf_project, record_export, render jsPDF, riwayat |
| storageService.js | Klien fungsi, progres unggah, penghapusan reservasi, URL privat |
| notificationService.js | Kotak notifikasi, jumlah belum dibaca, tandai sudah dibaca |
| realtimeService.js | Topik privat scanify:class:{uuid} dan scanify:user:{uuid} |
| settingsService.js | Tema, standar kualitas foto, ukuran PDF, preferensi notifikasi |
| migrationService.js | Cadangan JSON, impor v1/v2, RPC pemetaan ID |

## Operasi versi dan akses

- Operasi perubahan catatan, gambar, dan proyek PDF menerima versi yang dibaca klien. Konflik perlu dimuat ulang.
- Penukaran undangan mengembalikan classroom_id atau objek dengan pesan kesalahan. Token acak 96-bit disimpan sebagai hash. Batas akun adalah sepuluh percobaan per 15 menit. Transaksi mengunci undangan dan menghitung penggunaan setelah anggota baru terdaftar.
- Pemilik dapat memindahkan kepemilikan, mengubah pengaturan, serta menghapus kelas yang diarsip. Admin mengelola kontribusi dan anggota biasa. Anggota mengedit kontribusi sendiri. Pembaca dapat mengakses berkas yang diizinkan.
- Perubahan kelas mengirim sinyal tanpa isi pada topik privat. Klien memuat data lewat RLS. URL berkas berlaku dua menit.

## Fungsi scanify

- **POST /upload** menerima byte berkas, Content-Type, dan x-scanify-bucket. Fungsi memeriksa sesi, ukuran, format isi, serta kuota sebelum menyimpan berkas dengan nama acak. RPC lampiran memastikan reservasi, pemilik unggahan, dan objek Storage sesuai.
- **POST /discard** menerima objek JSON dengan paths untuk melepas reservasi pengguna yang belum dipakai.
