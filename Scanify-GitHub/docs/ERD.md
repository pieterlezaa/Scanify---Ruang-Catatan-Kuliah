# Relasi basis data Scanify

~~~mermaid
erDiagram
  AUTH_USERS ||--|| PROFILES : membuat
  PROFILES ||--|| USER_SETTINGS : menyimpan
  PROFILES ||--o{ COURSES : memiliki
  PROFILES ||--o{ CLASSROOMS : memiliki
  PROFILES ||--o{ CLASSROOM_MEMBERS : bergabung
  CLASSROOMS ||--o{ CLASSROOM_MEMBERS : beranggotakan
  CLASSROOMS ||--o{ CLASSROOM_INVITES : menerbitkan
  CLASSROOMS ||--o{ ACTIVITY_LOGS : mencatat
  COURSES o|--o{ MEETINGS : pribadi
  CLASSROOMS o|--o{ MEETINGS : bersama
  MEETINGS ||--o{ NOTES : berisi
  NOTES ||--o{ NOTE_PAGES : berisi
  NOTES ||--o{ COMMENTS : didiskusikan
  NOTES ||--o{ FAVORITES : ditandai
  PROFILES ||--o{ FAVORITES : menandai
  PROFILES ||--o{ NOTIFICATIONS : menerima
  CLASSROOMS o|--o{ PDF_PROJECTS : mengelompokkan
  PROFILES o|--o{ PDF_PROJECTS : membuat
  PDF_PROJECTS ||--o{ PDF_PROJECT_PAGES : menyusun
  NOTE_PAGES ||--o{ PDF_PROJECT_PAGES : dipilih
  PDF_PROJECTS ||--o{ PDF_EXPORTS : menghasilkan
~~~

Setiap pertemuan terkait dengan tepat satu mata kuliah pribadi atau satu kelas. Pemilik kelas dicatat pada kelas dan daftar anggota. Duplikat anggota, favorit, dan urutan halaman dicegah oleh batasan unik. Metadata menyimpan path berkas di enam bucket Storage privat. Skema app_private mencatat batas percobaan undangan, reservasi berkas, serta pemetaan ID impor.

Penghapusan akun mengalihkan kelas kepada admin atau anggota yang sesuai berdasarkan peran dan waktu bergabung. Kelas tanpa anggota lain dan materi pribadi pemilik dihapus. Materi bersama tetap tersimpan. Arsip kelas mengizinkan akses baca dan menonaktifkan pengeditan konten.
