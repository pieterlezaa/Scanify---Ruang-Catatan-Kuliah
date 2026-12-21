import { $, esc, date, bytes, roles, initials, icon, btn, link, iconButton, brand, field, select, check, empty, sectionHead, panel, crumb, media, pagination, tableRow, progressMarkup } from './ui.js';
import { acceptedImages } from './image.js';

const hostedTrial = import.meta.env.VITE_HOSTED_TRIAL === 'true';

export const nav = [
  ['beranda','home','Beranda'],['mata-kuliah','book','Mata Kuliah'],['kelas','users','Kelas Kolaborasi'],
  ['catatan','file','Catatan'],['pdf','pdf','PDF Studio'],['notifikasi','bell','Notifikasi'],['pengaturan','settings','Pengaturan'],
];
const entity = (value, action, attrs = '') => btn(value,action,'','small',attrs);
export const avatar = (person, css = '') => `<span class="avatar ${css}">${person?.avatar_path ? media('avatars',person.avatar_path,'Foto profil') : esc(initials(person?.full_name))}</span>`;
export const welcome = (mode, notice, allowMail, email) => {
  const copy = {
    login: ['Masuk ke Scanify','Gunakan email dan kata sandi untuk membuka catatan Anda.','Masuk'],
    register: ['Buat akun Scanify','Mulai simpan catatan dan berkolaborasi dengan kelas Anda.','Daftar'],
    forgot: ['Lupa kata sandi?','Kami akan mengirim tautan untuk mengatur ulang kata sandi.','Kirim tautan'],
    resend: ['Kirim ulang konfirmasi','Masukkan email yang Anda gunakan untuk mendaftar.','Kirim konfirmasi'],
    recover: ['Buat kata sandi baru','Gunakan setidaknya 8 karakter.','Simpan kata sandi'],
  }[mode];
  const pass = ['login','register','recover'].includes(mode);
  return `<div class="auth-layout"><main class="auth-main">${brand()}<section class="auth-center"><h1>${copy[0]}</h1><p>${copy[1]}</p>
    ${notice ? `<p class="${notice.error ? 'auth-error' : 'form-success'}" role="status">${esc(notice.text)}</p>` : ''}
    <form id="auth-form" class="auth-form">${mode === 'register' ? field('Nama lengkap','name','','required maxlength="100" autocomplete="name"') : ''}
    ${mode !== 'recover' ? field('Alamat email','email',email,'required maxlength="254" placeholder="nama@kampus.ac.id" autocomplete="email"','email') : ''}
    ${pass ? field('Kata sandi','password','',`required ${mode !== 'login' ? 'minlength="8"' : ''} maxlength="72" autocomplete="${mode === 'login' ? 'current-password' : 'new-password'}"`,'password') : ''}
    ${mode === 'recover' ? field('Ulangi kata sandi baru','repeat','','required minlength="8" maxlength="72" autocomplete="new-password"','password') : ''}
    ${mode === 'login' && !hostedTrial ? '<div class="auth-links"><button type="button" data-click="auth-mode" data-mode="resend">Kirim ulang konfirmasi</button><button type="button" data-click="auth-mode" data-mode="forgot">Lupa kata sandi?</button></div>' : ''}
    <p class="form-error" role="alert" hidden></p><button class="button primary" type="submit">${copy[2]}${icon('arrow')}</button></form>
    <div class="auth-links">${mode === 'login' ? (hostedTrial ? '<span>Gunakan akun uji Scanify.</span>' : '<span>Belum punya akun? <button type="button" data-click="auth-mode" data-mode="register">Daftar</button></span>') : '<button type="button" data-click="auth-mode" data-mode="login">Kembali ke halaman masuk</button>'}</div>
    </section><footer class="auth-foot">${allowMail ? '<a href="#/kotak-uji">Kotak masuk pengujian</a>' : 'Scanify · Ruang catatan kuliah'}</footer></main>
    <aside class="auth-visual"><img src="/buku.webp" alt="" fetchpriority="high"><div><h2>Catatan lebih rapi.<br>Belajar jadi lebih mudah.</h2><p>Pindai materi kuliah, susun PDF, dan berbagi catatan dengan teman sekelas.</p></div></aside></div>`;
};

export function shell(state) {
  const active = page => page === state.route.key || (page === 'kelas' && state.route.key === 'ruang') ||
    (page === 'mata-kuliah' && state.route.key === 'kuliah') || (page === 'catatan' && ['pertemuan','baca'].includes(state.route.key));
  const menu = (entries) => entries.map(([key,symbol,title]) => `<a class="nav-link ${active(key) ? 'active' : ''}" href="#/${key}" ${active(key) ? 'aria-current="page"' : ''}>${icon(symbol)}${title}</a>`).join('');
  return `<div class="shell"><aside class="sidebar" id="sidebar">${brand()}<nav class="nav-group" aria-label="Ruang kerja"><p class="nav-label">RUANG KERJA</p>${menu(nav.slice(0,5))}</nav>
  <nav class="nav-group" aria-label="Akun"><p class="nav-label">AKUN</p>${menu(nav.slice(5))}</nav>
  <div class="rail-footer"><a class="user-chip" href="#/pengaturan">${avatar(state.profile)}<span><b>${esc(state.profile?.full_name || 'Akun Scanify')}</b><small>${esc(state.user.email)}</small></span></a></div></aside>
  <div><header class="topbar"><div class="top-title">${iconButton('menu','Buka menu','menu').replace('class="icon-button"','class="icon-button mobile-menu"')}<h1 id="route-title">${esc(state.route.title)}</h1></div>
  <div class="top-actions"><form class="search-box" id="global-search">${icon('search')}<input name="search" type="search" placeholder="Cari catatan…" aria-label="Cari catatan" value="${esc(state.route.key === 'catatan' ? state.search : '')}"></form>
  <a href="#/notifikasi" class="icon-button" aria-label="Notifikasi" title="Notifikasi">${icon('bell')}<span class="badge-count" id="badge" hidden></span></a></div></header>
  <main class="content" id="content" aria-live="polite"><div class="loading">Memuat ruang kerja…</div></main></div></div>`;
}
function workCard(row, collaborative = false) {
  const group = collaborative ? 'ruang' : 'kuliah';
  return `<a class="card as-link" href="#/${group}/${row.id}">${row.cover_path ? media('classroom-covers',row.cover_path,'','cover-strip') : ''}
    <div class="card-body"><div class="card-top"><span class="tile ${collaborative ? 'violet' : ''}">${icon(collaborative ? 'users' : 'book')}</span>${row.is_archived ? '<span class="tag neutral">Diarsipkan</span>' : row.course_code ? `<span class="tag">${esc(row.course_code)}</span>` : ''}</div>
    <h3>${esc(row.name)}</h3><p>${esc(row.lecturer || (collaborative ? 'Kelas bersama' : 'Mata kuliah pribadi'))}</p><div class="card-foot"><time datetime="${esc(row.created_at)}">${date(row.created_at)}</time><span>${icon('arrow')}</span></div></div></a>`;
}
export function noteCard(row) {
  const first = [...(row.note_pages || [])].sort((a,b) => a.page_order-b.page_order)[0];
  const space = row.meetings?.courses?.name ?? row.meetings?.classrooms?.name ?? row.meetings?.title;
  return `<a class="card as-link" href="#/baca/${row.id}"><div class="thumb">${first ? media('thumbnails',first.thumbnail_path,'Pratinjau catatan') : icon('file')}</div>
    <div class="card-body"><h3>${esc(row.title)}</h3><p>${esc(space || 'Catatan')}${row.status === 'draft' ? ' · Draf' : ''}</p><p>${date(row.created_at)}</p></div></a>`;
}
export function dashboard(payload) {
  const { stats, courseRows, classRows, noteRows } = payload;
  const tiles = [['book','Mata kuliah',''],['users','Kelas kolaborasi','violet'],['file','Catatan','green'],['pdf','Ekspor PDF','amber']];
  const rooms = [...courseRows.slice(0,2).map(row => workCard(row)), ...classRows.slice(0,2).map(row => workCard(row,true))].slice(0,3);
  return `<section class="hero"><img src="/buku.webp" alt="" class="hero-image" fetchpriority="high"><div class="hero-copy"><h2>Catatan lebih rapi.<br>Belajar lebih mudah.</h2>
    <p>Kelola foto catatan kuliah, bagikan dengan teman sekelas, dan susun semuanya dalam satu PDF.</p>${btn('Buat mata kuliah','new-course','plus')}</div></section>
  <section class="stats" aria-label="Ringkasan ruang kerja">${tiles.map(([symbol,label,color],i) => `<div class="stat"><span class="tile ${color}">${icon(symbol)}</span><div><strong>${stats[i]}</strong><span>${label}</span></div></div>`).join('')}</section>
  <section class="dashboard-section">${sectionHead('Ruang belajar',rooms.length >= 3 ? '<div class="actions">' + btn('Buat kelas','new-class','plus','small') + link('Lihat mata kuliah','#/mata-kuliah','arrow','quiet') + '</div>' : link('Lihat mata kuliah','#/mata-kuliah','arrow','quiet'))}
  <div class="grid">${rooms.join('')}${rooms.length < 3 ? btn('Buat kelas kolaborasi','new-class','plus','card add-card') : ''}</div></section>
  <section class="dashboard-section">${sectionHead('Catatan terbaru',link('Lihat semua','#/catatan','arrow','quiet'))}
  ${noteRows.length ? `<div class="note-grid">${noteRows.slice(0,4).map(noteCard).join('')}</div>` : empty('file','Belum ada catatan','Tambahkan foto catatan pada pertemuan untuk mulai mengisi galeri Anda.',link('Buka mata kuliah','#/mata-kuliah','','soft'))}</section>`;
}
export function workspaceList(rows, collaborative, state) {
  const title = collaborative ? 'Kelas kolaborasi' : 'Mata kuliah pribadi';
  const action = collaborative ? 'new-class' : 'new-course';
  const label = collaborative ? 'Buat kelas' : 'Buat mata kuliah';
  return sectionHead(title,`<div class="actions">${collaborative ? btn('Gabung dengan kode','join','users') : ''}${btn(label,action,'plus','primary')}</div>`,
    collaborative ? 'Bergabung dengan kelas untuk berbagi catatan dan proyek PDF.' : 'Kelola pertemuan dan catatan pribadi Anda.') +
    `<form class="toolbar" id="local-search">${field('Cari nama','search',state.search,'maxlength="100"','search')}<div class="actions"><button class="button" type="submit">Cari</button></div></form>` +
    (rows.length ? `<div class="grid">${rows.map(row => workCard(row,collaborative)).join('')}</div>` :
      empty(collaborative ? 'users' : 'book',state.search ? 'Tidak ada hasil' : 'Belum ada ' + (collaborative ? 'kelas' : 'mata kuliah'),
      state.search ? 'Coba masukkan nama yang berbeda.' : 'Buat ruang belajar untuk menyiapkan pertemuan Anda.',btn(label,action,'plus','soft'))) +
    pagination('main',state.pages.main || 0,rows.length);
}
export function room(payload, state) {
  const { row, collaborative, meetings, role, roster, invites, activity } = payload;
  const owner = collaborative && role === 'owner';
  const manager = ['owner','admin'].includes(role);
  const writer = !collaborative || (role !== 'viewer' && !row.is_archived);
  const attrs = 'data-id="' + row.id + '"';
  const tools = collaborative
    ? `${owner ? btn('Pengaturan kelas','edit-room','settings','',attrs) : btn('Keluar kelas','leave-room','logout','',attrs)}${manager && writer ? btn('Buat undangan','invite','plus','primary',attrs) : ''}`
    : btn('Edit mata kuliah','edit-room','edit','',attrs);
  const schedule = panel('Pertemuan', (meetings.length ? meetings.map(item => tableRow(
    `<a href="#/pertemuan/${item.id}">${esc(item.title)}</a><p class="muted">Pertemuan ${item.meeting_number}${item.meeting_date ? ' · ' + date(item.meeting_date) : ''}</p>`,
    link('Buka','#/pertemuan/' + item.id,'arrow','small')
  )).join('') : empty('calendar','Belum ada pertemuan','Tambahkan pertemuan untuk mengatur catatan.')) +
    pagination('meet',state.pages.meet || 0,meetings.length), writer ? btn('Tambah pertemuan','new-meeting','plus','small primary',attrs) : '');
  return crumb(collaborative ? '#/kelas' : '#/mata-kuliah',collaborative ? 'Kelas kolaborasi' : 'Mata kuliah',row.name)
    + (row.cover_path ? media('classroom-covers',row.cover_path,'Sampul kelas','room-cover') : '')
    + `<section class="detail-head"><span class="tile ${collaborative ? 'violet' : ''}">${icon(collaborative ? 'users' : 'book')}</span><div><h2>${esc(row.name)}</h2><p>${[row.course_code,row.lecturer,collaborative ? roles[role] : 'Ruang pribadi',row.is_archived ? 'Diarsipkan' : null].filter(Boolean).map(esc).join(' · ')}</p>${row.description ? `<p>${esc(row.description)}</p>` : ''}</div><div class="actions">${tools}</div></section>`
    + (collaborative ? `<div class="two-col"><div class="stack">${schedule}
        ${manager ? panel('Undangan',(invites.length ? invites.map(inv => tableRow(
          `<b>${inv.is_active ? 'Kode undangan' : 'Undangan dicabut'}</b><p class="muted">${inv.usage_count}/${inv.max_uses} terpakai · Berlaku hingga ${date(inv.expires_at)}</p>`,
          inv.is_active ? entity('Cabut','revoke','data-id="' + inv.id + '"') : ''
        )).join('') : '<p class="muted">Belum ada undangan.</p>') + pagination('invite',state.pages.invite || 0,invites.length)) : ''}
        ${panel('Aktivitas kelas',(activity.length ? activity.map(event => tableRow(`<b>${esc(event.profiles?.full_name || 'Anggota kelas')}</b><p class="muted">${esc(activityText(event))} · ${date(event.created_at)}</p>`)).join('') : '<p class="muted">Belum ada aktivitas.</p>') + pagination('activity',state.pages.activity || 0,activity.length))}
        </div><div class="stack">${panel('Anggota kelas',roster.map(member => tableRow(
          `<div class="user-line">${avatar(member.profiles)}<div><b>${esc(member.profiles?.full_name || 'Anggota')}</b><p class="muted">${roles[member.role]}</p></div></div>`,
          manager && member.role !== 'owner' && (owner || member.role !== 'admin') ? iconButton('dots','Kelola anggota','member','data-id="' + member.user_id + '"') : ''
        )).join('') + pagination('roster',state.pages.roster || 0,roster.length))}
        ${manager && writer ? panel('Sampul kelas',`<p class="muted">Tambahkan gambar sampul yang bisa dilihat anggota kelas.</p>${btn('Unggah sampul','cover','image','small',attrs)}`) : ''}
        </div></div>` : schedule);
}
const activityText = event => (event.action_type === 'insert' ? 'menambahkan' : event.action_type === 'delete' ? 'menghapus' : 'memperbarui') +
  ' ' + ({ notes:'catatan', comments:'komentar', classroom_members:'anggota kelas', pdf_projects:'proyek PDF' }[event.entity_type] || 'data kelas');
export function meetingView({ row, space, writer, editor, removable, noteRows },state) {
  const collaborative=Boolean(row.classroom_id);
  return crumb('#/' + (collaborative ? 'ruang/' : 'kuliah/') + space.id,space.name,row.title)
    + `<section class="detail-head"><span class="tile">${icon('calendar')}</span><div><h2>${esc(row.title)}</h2><p>Pertemuan ${row.meeting_number}${row.meeting_date ? ' · ' + date(row.meeting_date) : ''}</p>${row.description ? `<p>${esc(row.description)}</p>` : ''}</div><div class="actions">
       ${editor ? btn('Edit pertemuan','edit-meeting','edit') : ''}${removable ? btn('Hapus','remove-meeting','trash','danger') : ''}${writer ? btn('Tambah catatan','new-note','plus','primary') : ''}</div></section>`
    + sectionHead('Catatan pertemuan') + (noteRows.length ? `<div class="note-grid">${noteRows.map(noteCard).join('')}</div>` :
    empty('file','Belum ada catatan','Unggah foto atau buat catatan teks untuk pertemuan ini.')) + pagination('main',state.pages.main || 0,noteRows.length);
}
export function notesGallery(rows,state) {
  return sectionHead(state.favorite ? 'Catatan favorit' : 'Galeri catatan',`<div class="actions">${btn(state.favorite ? 'Semua catatan' : 'Favorit','favorites','star')}${link('Pilih pertemuan','#/mata-kuliah','plus','primary')}</div>`,
    state.search ? 'Hasil pencarian untuk “' + state.search + '”' : 'Temukan foto dan catatan dari ruang belajar Anda.')
    + (rows.length ? `<div class="note-grid">${rows.map(noteCard).join('')}</div>` : empty('file','Catatan belum ditemukan','Tambahkan catatan dari salah satu pertemuan atau coba kata pencarian lain.'))
    + pagination('main',state.pages.main || 0,rows.length);
}
export function noteView({ row, owner, writer, manager, favorite, comments },state) {
  const attrs = page => 'data-id="' + page.id + '"';
  const canEdit = writer && (owner || manager);
  return crumb('#/pertemuan/' + row.meeting_id,row.meetings.title,row.title)
    + `<section class="detail-head"><span class="tile">${icon('file')}</span><div><h2>${esc(row.title)}</h2><p>${date(row.created_at)}${row.status === 'draft' ? ' · Draf' : ''}</p>${row.description ? '<p>' + esc(row.description) + '</p>' : ''}</div><div class="actions">
      ${btn(favorite ? 'Hapus favorit' : 'Favorit','star','star')}${canEdit ? (row.status === 'draft' ? btn('Publikasikan','publish','check','primary') : '') + btn('Edit catatan','edit-note','edit') + btn('Hapus','remove-note','trash','danger') : ''}</div></section>`
    + sectionHead('Halaman catatan',canEdit ? btn('Unggah halaman','add-pages','upload','primary') : '')
    + (row.note_pages.length ? `<div class="grid scan-grid">${row.note_pages.map((page,index) => `<article class="card scan-page"><div class="thumb">${media('thumbnails',page.thumbnail_path,'Pratinjau halaman ' + (index + 1))}</div>
      <div class="card-body"><h3>Halaman ${index + 1}</h3><p>${page.image_width} × ${page.image_height} · ${bytes(page.processed_file_size)}</p><div class="actions">
      ${btn('Buka','view-page','image','small',attrs(page))}${iconButton('download','Unduh gambar','download-page',attrs(page))}
      ${page.original_image_path ? btn('Asli','download-original','','small',attrs(page)) : ''}
      ${canEdit ? btn('Edit','editor','edit','small',attrs(page)) + iconButton('up','Geser ke atas','move-page',attrs(page) + ' data-dir="-1" ' + (!index ? 'disabled' : '')) +
        iconButton('down','Geser ke bawah','move-page',attrs(page) + ' data-dir="1" ' + (index === row.note_pages.length - 1 ? 'disabled' : '')) +
        iconButton('trash','Hapus halaman','remove-page',attrs(page)) : ''}</div></div></article>`).join('')}</div>` :
      empty('image','Belum ada foto','Catatan dapat berisi teks atau beberapa foto hasil pindai.'))
    + `<div class="dashboard-section">${panel('Komentar',(comments.length ? comments.map(comment => tableRow(
      `<b>${esc(comment.profiles?.full_name || 'Pengguna Scanify')}</b><p>${esc(comment.content)}</p><p class="muted">${date(comment.created_at)}</p>`,
      writer ? ((comment.user_id === state.user.id ? entity('Edit','edit-comment','data-id="' + comment.id + '"') : '') +
        (comment.user_id === state.user.id || manager ? entity('Hapus','remove-comment','data-id="' + comment.id + '"') : '')) : ''
    )).join('') : '<p class="muted">Belum ada komentar.</p>') + pagination('comments',state.pages.comments || 0,comments.length) +
    (writer ? `<form id="comment-form" class="inline-form">${field('Tambah komentar','comment','','required maxlength="3000"')}<button class="button primary" type="submit">Kirim</button></form>` : ''))}</div>`;
}
export function pdfList(rows,state) {
  return sectionHead('Proyek PDF',btn('Buat proyek','new-pdf','plus','primary'),'Susun halaman scan dari catatan dan simpan PDF Anda.')
    + (rows.length ? `<div class="grid">${rows.map(row => `<a class="card as-link" href="#/proyek/${row.id}"><div class="card-body"><div class="card-top"><span class="tile violet">${icon('pdf')}</span><span class="tag">${esc(row.page_size.toUpperCase())}</span></div><h3>${esc(row.title)}</h3><p>${esc(row.classrooms?.name || 'Proyek pribadi')}</p><div class="card-foot"><span>${date(row.updated_at)}</span>${icon('arrow')}</div></div></a>`).join('')}</div>` :
      empty('pdf','Belum ada proyek PDF','Buat proyek untuk memilih halaman yang ingin Anda gabungkan.'))
    + pagination('main',state.pages.main || 0,rows.length);
}
function pdfRows(items, editable) {
  return items.map(({ id, title, order, thumbnail }, index) => `<div class="list-row pdf-row" data-page-id="${id}" draggable="${editable}">
    <div class="row-title">${media('thumbnails',thumbnail,'','mini-thumb')}<div><b>${index + 1}. ${esc(title)}</b><p class="muted">Halaman catatan ${order}</p></div></div><div class="row-actions">
      ${editable ? iconButton('up','Pindah ke atas','move-pdf','data-dir="-1" data-id="' + id + '" ' + (!index ? 'disabled' : '')) +
      iconButton('down','Pindah ke bawah','move-pdf','data-dir="1" data-id="' + id + '" ' + (index === items.length - 1 ? 'disabled' : '')) +
      iconButton('close','Keluarkan dari proyek','take-pdf','data-id="' + id + '"') : ''}</div></div>`).join('');
}
export function pdfProject({ row, canEdit, candidates, exports, draft },state) {
  const values = draft?.values || row;
  const selected = draft?.pages || [];
  return crumb('#/pdf','PDF Studio',row.title)
    + `<section class="detail-head"><span class="tile violet">${icon('pdf')}</span><div><h2>${esc(row.title)}</h2><p>${row.classroom_id ? 'Proyek kelas' : 'Proyek pribadi'} · ${row.pages.length} halaman tersimpan</p></div><div class="actions">
      ${canEdit ? btn('Hapus proyek','remove-pdf','trash','danger') : ''}${btn('Ekspor PDF','export-pdf','download','primary',row.pages.length ? '' : 'disabled')}</div></section>`
    + `<div class="two-col"><div class="stack">${panel('Halaman PDF', (selected.length ? pdfRows(selected,canEdit) : '<p class="muted">Belum ada halaman yang dipilih.</p>'))}
      ${canEdit ? panel('Pilih halaman', (candidates.length ? candidates.map(item => tableRow(
        `<div class="user-line">${media('thumbnails',item.thumbnail_path,'','mini-thumb')}<span><b>${esc(item.notes.title)}</b><p class="muted">Halaman ${item.page_order}</p></span></div>`,
        selected.some(p => p.id === item.id) ? '<span class="tag">Dipilih</span>' : entity('Tambahkan','put-pdf','data-id="' + item.id + '"')
      )).join('') : '<p class="muted">Belum ada foto catatan di ruang ini.</p>') + pagination('candidates',state.pages.candidates || 0,candidates.length)) : ''}
      </div><div class="stack">${panel('Pengaturan PDF',`<form class="stack" id="pdf-form">
      ${field('Judul','title',values.title,'required maxlength="150" ' + (canEdit ? '' : 'disabled'))}
      ${select('Ukuran kertas','page_size',values.page_size,[['a4','A4'],['a5','A5'],['letter','Letter']],canEdit ? '' : 'disabled')}
      ${select('Orientasi','orientation',values.orientation,[['portrait','Potret'],['landscape','Lanskap']],canEdit ? '' : 'disabled')}
      ${field('Margin (mm)','margin',values.margin,'required min="0" max="35" ' + (canEdit ? '' : 'disabled'),'number')}
      ${field('Kualitas foto (%)','image_quality',values.image_quality,'required min="35" max="98" ' + (canEdit ? '' : 'disabled'),'number')}
      ${canEdit ? '<button class="button primary" type="submit">Simpan proyek</button>' : ''}</form>`)}
      ${panel('Riwayat ekspor',(exports.length ? exports.map(item => tableRow(`<b>${esc(item.file_name)}</b><p class="muted">${date(item.created_at)} · ${bytes(item.file_size)}</p>`,
      iconButton('download','Unduh PDF tersimpan','existing-pdf','data-id="' + item.id + '"'))).join('') : '<p class="muted">Belum ada PDF tersimpan.</p>') +
      pagination('exports',state.pages.exports || 0,exports.length))}</div></div>`;
}
export function notificationView(rows,state) {
  return sectionHead('Notifikasi','','Aktivitas catatan dan komentar di kelas Anda.')
    + (rows.length ? `<section class="panel">${rows.map(row => `<div class="list-row ${row.is_read ? '' : 'unread'}"><div>
       <b>${esc(row.title)}</b><p>${esc(row.message)}</p><p class="muted">${date(row.created_at)}</p></div><div class="row-actions">
       ${row.reference_id ? link('Buka catatan','#/baca/' + row.reference_id,'arrow','small') : ''}${row.is_read ? '' : entity('Tandai dibaca','read-notification','data-id="' + row.id + '"')}</div></div>`).join('')}</section>` :
      empty('bell','Tidak ada notifikasi','Pembaruan dari kelas Anda akan muncul di sini.'))
    + pagination('main',state.pages.main || 0,rows.length);
}
export function settingsView({ used },state) {
  const { profile, prefs } = state;
  const quota = Number(import.meta.env.VITE_QUOTA_MB || 250) * 1048576;
  return sectionHead('Pengaturan akun',btn('Keluar','logout','logout')) + `<div class="two-col"><div class="stack">
    ${panel('Profil',`<form class="stack" id="profile-form"><div class="user-line">${avatar(profile,'large')}${btn('Ganti foto profil','avatar','image','small')}</div><div class="form-grid">
      ${field('Nama lengkap','full_name',profile.full_name,'required maxlength="100"')}
      ${field('Nama pengguna','username',profile.username,'pattern="[a-z0-9_]{3,32}" placeholder="nama_pengguna" maxlength="32"')}
      ${field('Universitas','university',profile.university,'maxlength="120"')}${field('Program studi','study_program',profile.study_program,'maxlength="120"')}</div>
      ${field('Email akun','email',state.user.email,'disabled','email')}<div><button class="button primary" type="submit">Simpan profil</button></div></form>`)}
    ${panel('Preferensi',`<form class="stack" id="prefs-form"><div class="form-grid">
      ${select('Tema','theme',prefs.theme,[['system','Ikuti perangkat'],['light','Terang'],['dark','Gelap']])}
      ${field('Kualitas foto bawaan (%)','default_image_quality',prefs.default_image_quality,'min="35" max="98" required','number')}
      ${select('Ukuran PDF bawaan','default_pdf_page_size',prefs.default_pdf_page_size,[['a4','A4'],['a5','A5'],['letter','Letter']])}
      </div>${check('Terima notifikasi aktivitas kelas','classroom',prefs.notification_preferences.classroom !== false)}
      <div><button class="button primary" type="submit">Simpan preferensi</button></div></form>`)}
    </div><div class="stack">
    ${panel('Penyimpanan',`<p class="muted">${bytes(used)} dari ${bytes(quota)} terpakai</p><progress class="storage-meter" max="${quota}" value="${Math.min(quota,used)}"></progress>
      <p class="muted">JPG, PNG, dan WebP hingga ${Number(import.meta.env.VITE_UPLOAD_MAX_MB || 15)} MB per foto.</p>`)}
    ${panel('Cadangan dan impor',`<div class="stack"><p class="muted">Cadangkan catatan pribadi sebagai JSON atau pulihkan data dari Scanify versi lama.</p>
      ${btn('Unduh cadangan','backup','download')}${btn('Impor cadangan JSON','import-file','upload')}${btn('Impor dari browser lama','import-local','upload')}${progressMarkup('Memproses cadangan')}</div>`)}
    ${panel('Keamanan akun',`<div class="stack">${btn('Ubah kata sandi','password','lock')}</div>`)}
    </div></div>`;
}
export const imagePicker = (multiple = false) => field(multiple ? 'Pilih foto' : 'Pilih foto profil atau sampul','images','',`required accept="${acceptedImages}" ${multiple ? 'multiple' : ''}`,'file');
