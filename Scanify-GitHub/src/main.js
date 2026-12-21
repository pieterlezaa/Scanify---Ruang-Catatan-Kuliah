import './styles.css';
import { auth } from './services/authService.js';
import { supabase, data, list, rpc } from './services/supabaseClient.js';
import { profile } from './services/profileService.js';
import { courses } from './services/courseService.js';
import { classrooms } from './services/classroomService.js';
import { invitations } from './services/invitationService.js';
import { meetings } from './services/meetingService.js';
import { notes } from './services/noteService.js';
import { pdf } from './services/pdfService.js';
import { notifications } from './services/notificationService.js';
import { settings } from './services/settingsService.js';
import { watch, unwatch } from './services/realtimeService.js';
import { signed, readFile, clearFileCache, download } from './services/storageService.js';
import { backupPersonal, importBackup, localLegacy, parseBackup } from './services/migrationService.js';
import { prepareImage, acceptedImages } from './image.js';
import { editImage } from './editor.js';
import { $, esc, roles, icon, date, brand, btn, link, field, area, select, check, dialog, ask, toast, message, empty, progress, progressMarkup } from './ui.js';
import * as view from './views.js';

const root = $('#app');
const canTestMail = import.meta.env.VITE_TEST_MAIL === 'true';
const state = { route:null, user:null, profile:null, prefs:null, authMode:'login', search:'', pages:{}, favorite:false, info:null, draft:null };
let payload = {};
let currentLoad = 0;
let liveTimer, dragId, authReady = false;
let lazy;
const own = id => state.user?.id === id;
const writable = (role, room) => Boolean(role && role !== 'viewer' && !room?.is_archived);
const managed = role => ['owner','admin'].includes(role);
const value = (form, key) => String(form.get(key) ?? '').trim();
const optional = (form,key) => value(form,key) || null;
const number = (form,key) => Number(form.get(key));
const password = (form,key = 'password') => String(form.get(key) ?? '');
const reload = () => load();
const go = (path) => { if (location.hash === '#/' + path) return routeChanged(); location.hash = '#/' + path; };
const nav = Object.fromEntries(view.nav.map(([id,,title]) => [id,title]));
Object.assign(nav,{ ruang:'Kelas Kolaborasi', kuliah:'Mata Kuliah', pertemuan:'Pertemuan', baca:'Catatan', proyek:'PDF Studio', 'kotak-uji':'Kotak Masuk Pengujian' });
const validUUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function route() {
  const parts = location.hash.replace(/^#\/?/,'').split('/');
  const key = Object.hasOwn(nav,parts[0]) ? parts[0] : 'beranda';
  const id = validUUID.test(parts[1] || '') ? parts[1] : null;
  return { key,id,title:nav[key] };
}
function renderAuth() {
  if (state.route?.key === 'kotak-uji' && canTestMail) { showMailbox(); return; }
  root.innerHTML = view.welcome(state.authMode,state.info,canTestMail,state.authEmail);
}
function liveChange() {
  clearTimeout(liveTimer);
  liveTimer = setTimeout(() => {
    if (!state.user || !$('#content')) return;
    updateCount();
    if (!$('#dialog').open && !$('#pdf-form')?.contains(document.activeElement) && !$('#comment-form')?.contains(document.activeElement)) load({ quiet:true });
  },230);
}
function setUser(user) {
  const previous = state.user?.id;
  state.user = user;
  if (previous !== user?.id) {
    state.profile = state.prefs = state.draft = null;
    clearFileCache();
    currentLoad++;
    state.pages = {};
    state.search = '';
    $('#dialog').close();
    unwatch().catch(() => {});
  }
}
async function routeChanged() {
  if (!authReady) return;
  const before = state.route;
  state.route = route();
  if (!before || before.key !== state.route.key || before.id !== state.route.id) {
    state.pages = {};
    if (!['catatan','kelas','mata-kuliah'].includes(state.route.key)) state.search = '';
    if (before?.key !== state.route.key && !state.carrySearch) state.search = '';
    state.carrySearch = false;
    if (state.route.key !== 'proyek' || state.route.id !== state.draft?.id) state.draft = null;
  }
  if (state.route.key === 'kotak-uji' && canTestMail) { await showMailbox(); return; }
  if (!state.user || state.authMode === 'recover') { renderAuth(); return; }
  if (!$('#content')) root.innerHTML = view.shell(state);
  $('#sidebar')?.classList.remove('open');
  $('#route-title').textContent = state.route.title;
  for (const anchor of document.querySelectorAll('.nav-link')) {
    const target = anchor.hash.slice(2);
    const alias = { ruang:'kelas',kuliah:'mata-kuliah',pertemuan:'catatan',baca:'catatan',proyek:'pdf' };
    const active = target === (alias[state.route.key] || state.route.key);
    anchor.classList.toggle('active',active);
    if (active) anchor.setAttribute('aria-current','page'); else anchor.removeAttribute('aria-current');
  }
  const search = $('#global-search input');
  search.value = state.route.key === 'catatan' ? state.search : '';
  window.scrollTo(0,0);
  await load();
}
function mediaLinks() {
  lazy?.disconnect();
  const images = document.querySelectorAll('img[data-file]');
  const observe = entry => {
    const img = entry.target;
    lazy?.unobserve(img);
    signed(img.dataset.bucket,img.dataset.file).then(url => {
      if (img.isConnected && url) img.src = url;
    }).catch(() => {
      if (img.isConnected) img.parentElement?.classList.add('missing-media');
    });
  };
  lazy = new IntersectionObserver(entries => entries.filter(entry => entry.isIntersecting).forEach(observe),{ rootMargin:'180px' });
  images.forEach(img => { if (!img.src) lazy.observe(img); });
}
async function updateCount() {
  try {
    const count = await notifications.count();
    const badge = $('#badge');
    if (badge) { badge.hidden = !count; badge.textContent = count > 99 ? '99+' : count; }
  } catch { /* the notifications view displays request errors */ }
}
async function exact(table) {
  const result = await supabase.from(table).select('id',{ count:'exact',head:true });
  if (result.error) throw result.error;
  return result.count;
}
async function roleAt(id) {
  if (!id) return { role:null, space:null };
  const [membership,space] = await Promise.all([classrooms.role(id,state.user.id),classrooms.read(id)]);
  return { role:membership?.role,space };
}
function isMissing() { throw Error('Data tidak ditemukan atau akses Anda sudah berubah.'); }
async function getView(key,id) {
  const pg = state.pages;
  const userId = state.user.id;
  switch (key) {
    case 'beranda': {
      const [stats,courseRows,classRows,noteRows] = await Promise.all([
        Promise.all([exact('courses'),exact('classrooms'),notes.count(),exact('pdf_exports')]),
        courses.list(),classrooms.list(),notes.list(),
      ]);
      return { html:view.dashboard({ stats,courseRows,classRows,noteRows }) };
    }
    case 'mata-kuliah':
    case 'kelas': {
      const collaborative=key==='kelas';
      const rows = await (collaborative ? classrooms : courses).list(pg.main,state.search);
      return { html:view.workspaceList(rows,collaborative,state) };
    }
    case 'kuliah':
    case 'ruang': {
      const collaborative=key==='ruang';
      const row=await (collaborative ? classrooms : courses).read(id);
      if (!row) isMissing();
      const role=collaborative ? (await classrooms.role(id,userId))?.role : 'owner';
      const [sessions,roster,invites,activity]=await Promise.all([
        meetings.list(collaborative ? 'class' : 'course',id,pg.meet),
        collaborative ? classrooms.members(id,pg.roster) : [],
        collaborative && managed(role) ? invitations.list(id,pg.invite) : [],
        collaborative ? classrooms.activity(id,pg.activity) : [],
      ]);
      const selected={ row,collaborative,meetings:sessions,roster,role,invites,activity };
      return { html:view.room(selected,state), selected, room:collaborative ? id : null };
    }
    case 'pertemuan': {
      const row=await meetings.read(id);
      if (!row) isMissing();
      const { role,space } = row.classroom_id ? await roleAt(row.classroom_id) : { role:'owner',space:await courses.read(row.course_id) };
      if (!space) isMissing();
      const writer=writable(role,space);
      const selected={ row,space,writer,editor:writer && (own(row.created_by) || managed(role)),removable:writer && managed(role),
        noteRows:await notes.list({ page:pg.main,meeting:id }) };
      return { html:view.meetingView(selected,state),selected,room:row.classroom_id };
    }
    case 'catatan': return { html:view.notesGallery(await notes.list({ page:pg.main,search:state.search,favorite:state.favorite }),state) };
    case 'baca': {
      const row=await notes.read(id);
      if (!row) isMissing();
      const room=row.meetings.classroom_id;
      const { role,space }=room ? await roleAt(room) : { role:'owner',space:null };
      const [comments,favorite]=await Promise.all([notes.comments(id,pg.comments),notes.favorite(id)]);
      const selected={ row,owner:own(row.owner_id),writer:writable(role,space),manager:managed(role),favorite,comments };
      return { html:view.noteView(selected,state),selected,room };
    }
    case 'pdf': return { html:view.pdfList(await pdf.list(pg.main),state) };
    case 'proyek': {
      const row=await pdf.read(id);
      if (!row) isMissing();
      const room=row.classroom_id;
      const { role,space }=room ? await roleAt(room) : { role:'owner',space:null };
      const canEdit=writable(role,space) && (own(row.owner_id) || managed(role));
      const [candidates,exports] = await Promise.all([canEdit ? pdf.candidates(room,pg.candidates) : [], pdf.exports(id,pg.exports)]);
      const draft=state.draft?.id === id && state.draft.dirty ? state.draft : {
        id, version:row.version, dirty:false, values:{ ...row }, pages:row.pages.map(entry => ({
          id:entry.note_page_id,title:entry.note_pages.notes.title,order:entry.note_pages.page_order,thumbnail:entry.note_pages.thumbnail_path,
        })),
      };
      const selected={ row,canEdit,candidates,exports,draft };
      return { html:view.pdfProject(selected,state),selected,room };
    }
    case 'notifikasi': return { html:view.notificationView(await notifications.list(pg.main),state) };
    case 'pengaturan': return { html:view.settingsView({ used:await rpc('storage_usage') },state) };
    default: return { html:empty('file','Halaman tidak ditemukan','Pilih halaman dari menu.') };
  }
}
async function load({ quiet=false } = {}) {
  if (!state.user || !$('#content')) return;
  const index=++currentLoad;
  const { key,id }=state.route;
  const target=$('#content');
  if (!quiet) target.setAttribute('aria-busy','true');
  try {
    if (!state.profile || !state.prefs) {
      const [person,prefs]=await Promise.all([profile.read(state.user.id),settings.read(state.user.id)]);
      if (index!==currentLoad) return;
      state.profile=person; state.prefs=prefs;
      document.documentElement.dataset.theme=prefs.theme;
      const chip=$('.user-chip');
      if (chip) chip.innerHTML=view.avatar(person) + `<span><b>${esc(person.full_name)}</b><small>${esc(state.user.email)}</small></span>`;
    }
    const result=await getView(key,id);
    if (index!==currentLoad) return;
    payload=result.selected || {};
    if (payload.draft) state.draft=payload.draft;
    target.innerHTML=result.html;
    mediaLinks();
    await watch(state.user.id,result.room ? [result.room] : [],liveChange);
    updateCount();
  } catch(err) {
    if (index!==currentLoad) return;
    if (quiet && err.message !== 'Data tidak ditemukan atau akses Anda sudah berubah.' && target.querySelector('.panel,.hero,.card')) return;
    payload={};
    watch(state.user.id,[],liveChange).catch(() => {});
    target.innerHTML=empty('file','Halaman belum dapat dibuka',message(err),btn('Coba lagi','reload','rotate','soft'));
  } finally { if (index===currentLoad) target.removeAttribute('aria-busy'); }
}
async function showMailbox() {
  root.innerHTML=`<main class="content auth-mail">${brand()}<div class="dashboard-section"><h1>Kotak masuk pengujian</h1><p class="muted">Email verifikasi dan pemulihan khusus pratinjau privat ini.</p></div><div class="dashboard-section actions">${link('Kembali ke Scanify','#/beranda')}${btn('Muat ulang','refresh-mail','rotate')}</div><div id="mail-content" class="dashboard-section loading">Memuat email…</div></main>`;
  try {
    const response=await fetch('/kotak-uji-api');
    const rows=await response.json();
    if (!response.ok) throw Error(rows.error);
    const target=$('#mail-content');
    if (!target) return;
    target.className='panel dashboard-section';
    target.innerHTML=rows.length ? rows.map(email => `<div class="list-row"><div><b>${esc(email.subject)}</b><p class="muted">${esc(email.to)} · ${date(email.created)}</p></div>
      ${link(email.type==='recovery' ? 'Atur ulang kata sandi' : 'Konfirmasi email','/?token_hash=' + encodeURIComponent(email.token) + '&type=' + email.type,'arrow','small')}</div>`).join('')
      : '<p class="muted">Belum ada email. Daftar akun atau minta tautan pemulihan terlebih dahulu.</p>';
  } catch(err) { const target=$('#mail-content'); if (target) target.textContent=message(err); }
}
async function authenticate(form) {
  const input=new FormData(form);
  const mode=state.authMode;
  const email=value(input,'email');
  state.authEmail=email;
  state.info=null;
  if (mode==='login') {
    const { user }=await auth.login(email,password(input));
    setUser(user);
  } else if (mode==='register') {
    await auth.register(value(input,'name'),email,password(input));
    state.info={ text:'Periksa email Anda untuk mengonfirmasi pendaftaran.' };
    state.authMode='login';
  } else if (mode==='forgot') {
    await auth.forgot(email);
    state.info={ text:'Jika email terdaftar, tautan pemulihan telah dikirim.' };
    state.authMode='login';
  } else if (mode==='resend') {
    await auth.resend(email);
    state.info={ text:'Jika email menunggu konfirmasi, tautan baru telah dikirim.' };
    state.authMode='login';
  } else {
    if (password(input)!==password(input,'repeat')) throw Error('Kedua kata sandi harus sama.');
    await auth.password(password(input));
    state.authMode='login';
    toast('Kata sandi berhasil diperbarui.');
  }
  await routeChanged();
}

function roomInputs(row={}, collaborative=false) {
  return `<div class="form-grid"><div class="full">${field('Nama','name',row.name,'required maxlength="120"')}</div>
    ${field('Kode mata kuliah','course_code',row.course_code,'maxlength="30"')}${field('Pengajar','lecturer',row.lecturer,'maxlength="120"')}
    ${!collaborative ? field('Warna','color',row.color || '#3455eb','','color') : ''}
    ${collaborative && row.id ? select('Akses undangan','visibility',row.visibility,[['private','Hanya anggota saat ini'],['invite','Kode undangan aktif']]) : ''}
    <div class="full">${area('Deskripsi','description',row.description)}</div></div>`;
}
function roomValues(input,collaborative) {
  const values={ name:value(input,'name'),course_code:optional(input,'course_code'),lecturer:optional(input,'lecturer'),description:optional(input,'description') };
  if (!collaborative) values.color=value(input,'color');
  else if (input.has('visibility')) values.visibility=value(input,'visibility');
  return values;
}
function roomForm(collaborative,row) {
  const label=collaborative ? 'kelas' : 'mata kuliah';
  const archive=row && collaborative ? check('Arsipkan kelas (anggota masih dapat membaca)','archived',row.is_archived) : '';
  const removeButton=row && (!collaborative || row.is_archived) ? btn('Hapus ' + label,'remove-room','trash','danger') : '';
  dialog(row ? 'Edit ' + label : 'Buat ' + label,roomInputs(row,collaborative) + archive + removeButton,async input => {
    const service=collaborative ? classrooms : courses;
    const values=roomValues(input,collaborative);
    if (row && collaborative) values.is_archived=input.has('archived');
    const result=await (row ? service.save(row.id,values) : service.create(values));
    toast(row ? 'Perubahan tersimpan.' : 'Ruang berhasil dibuat.');
    return () => row ? reload() : go((collaborative ? 'ruang/' : 'kuliah/') + result.id);
  },{ label:row ? 'Simpan':'Buat' });
}
function scheduleForm(row=null) {
  const room=payload.row;
  dialog(row ? 'Edit pertemuan' : 'Tambah pertemuan',`<div class="form-grid"><div class="full">${field('Judul','title',row?.title,'maxlength="150" required')}</div>
    ${field('Nomor pertemuan','meeting_number',row?.meeting_number || Math.max(0,...(payload.meetings || []).map(x=>x.meeting_number))+1,'min="1" max="999" required','number')}
    ${field('Tanggal','meeting_date',row?.meeting_date,'','date')}<div class="full">${area('Deskripsi','description',row?.description)}</div></div>`,async input => {
    const info={ title:value(input,'title'),meeting_number:number(input,'meeting_number'),meeting_date:optional(input,'meeting_date'),description:optional(input,'description') };
    const result=await (row ? meetings.save(row.id,info) : meetings.create({ ...info,[payload.collaborative?'classroom_id':'course_id']:room.id }));
    toast('Pertemuan tersimpan.');
    return () => row ? reload() : go('pertemuan/' + result.id);
  });
}
async function uploadPages(noteId,files) {
  for (const [index,file] of files.entries()) {
    const q=state.prefs.default_image_quality;
    progress(index/files.length,'Mengolah ' + file.name);
    const images=await prepareImage(file,q);
    await notes.savePage(noteId,images,{quality:q},null,fraction => progress((index+fraction)/files.length));
  }
}
function noteForm(row=null) {
  const sheet=payload.row;
  const upload=row ? '' : `<label class="field"><span>Foto (opsional)</span><input type="file" name="images" multiple accept="${acceptedImages}"></label>`+progressMarkup('Mengunggah foto');
  dialog(row ? 'Edit catatan' : 'Tambah catatan',field('Judul','title',row?.title,'required maxlength="150"')+area('Isi catatan','description',row?.description)+upload,async input => {
    const title=value(input,'title'), description=optional(input,'description');
    if (row) {
      await notes.edit(row,{title,description});
      toast('Catatan tersimpan.');
      return reload;
    }
    const files=input.getAll('images').filter(file=>file.size);
    if (files.length>20) throw Error('Unggah hingga 20 foto sekaligus.');
    const created=await notes.create(sheet.id,title,description,files.length ? 'draft' : 'ready');
    if (files.length) {
      try {
        await uploadPages(created.id,files);
        const fresh=await notes.read(created.id);
        await notes.edit(fresh,{publish:true});
      } catch(err) {
        toast('Draf disimpan. ' + message(err),true);
        return () => go('baca/' + created.id);
      }
    }
    toast('Catatan tersimpan.');
    return () => go('baca/' + created.id);
  },{ label:'Simpan catatan' });
}
function addPages() {
  const row=payload.row;
  dialog('Unggah halaman',view.imagePicker(true)+progressMarkup('Mengunggah halaman'),async input => {
    const files=input.getAll('images').filter(file=>file.size);
    if (!files.length || files.length>20 || row.note_pages.length + files.length > 100) throw Error('Unggah hingga 20 foto per batch dan 100 halaman per catatan.');
    try { await uploadPages(row.id,files); }
    catch(err) { toast('Unggahan terhenti. Halaman yang sudah masuk tetap tersimpan. ' + message(err),true); return reload; }
    toast('Halaman berhasil ditambahkan.');
    return reload;
  },{label:'Unggah'});
}
const selectedPage = id => payload.row.note_pages.find(page=>page.id===id);
function pdfDraftValues() {
  const form=$('#pdf-form');
  if (!form || !payload.canEdit) return;
  const input=new FormData(form);
  Object.assign(state.draft.values,{ title:value(input,'title'),page_size:value(input,'page_size'),
    orientation:value(input,'orientation'),margin:number(input,'margin'),image_quality:number(input,'image_quality') });
}
function repaintPdf() {
  payload.draft=state.draft;
  $('#content').innerHTML=view.pdfProject(payload,state);
  mediaLinks();
}
function movePdf(id,dir,targetId) {
  pdfDraftValues();
  const pages=state.draft.pages;
  const from=pages.findIndex(x=>x.id===id);
  const to=targetId ? pages.findIndex(x=>x.id===targetId) : from+dir;
  if (from<0 || to<0 || to>=pages.length || from===to) return;
  pages.splice(to,0,pages.splice(from,1)[0]);
  state.draft.dirty=true;
  repaintPdf();
}
function importConfirm(backup) {
  dialog('Konfirmasi impor',`<p class="dialog-copy">Impor ${backup.workspaces.length} pertemuan dan ${backup.notes.length} catatan ke akun ini? Data lama di perangkat Anda tetap tersimpan.</p>${progressMarkup('Mengimpor data')}`,async () => {
    const result=await importBackup(backup,state.user.id,(done,total,label)=>progress(total ? done/total : 1,label));
    toast(result.imported + ' entri diproses, ' + result.skipped + ' sudah tersedia, ' + result.failures.length + ' gagal.',Boolean(result.failures.length));
    return async () => {
      state.prefs=await settings.read(state.user.id);
      document.documentElement.dataset.theme=state.prefs.theme;
      await reload();
      if (result.failures.length) dialog('Hasil impor',`<p>Periksa masalah berikut. Anda dapat menjalankan impor kembali.</p><ul>${result.failures.slice(0,30).map(x=>'<li>'+esc(x)+'</li>').join('')}</ul>`);
    };
  },{label:'Impor ke akun'});
}

const actions = {
  'auth-mode': el=>{ state.authMode=el.dataset.mode; state.info=null; if (state.authMode==='login' && state.user) routeChanged(); else renderAuth(); },
  'refresh-mail':showMailbox,
  'close':()=>$('#dialog').close(),
  'menu':()=>$('#sidebar')?.classList.toggle('open'),
  'reload':reload,
  'pager':el=>{ state.pages[el.dataset.key]=Number(el.dataset.page); return reload(); },
  'new-course':()=>roomForm(false),
  'new-class':()=>roomForm(true),
  'edit-room':()=>roomForm(payload.collaborative,payload.row),
  'remove-room':()=>{
    const { row,collaborative }=payload;
    ask('Hapus ruang belajar','Seluruh pertemuan, catatan, dan komentar di ruang ini akan dihapus.',async ()=>{
      await (collaborative ? classrooms : courses).remove(row.id);
      toast('Ruang belajar dihapus.');
      return () => go(collaborative ? 'kelas':'mata-kuliah');
    },'Hapus ruang');
  },
  'leave-room':()=>ask('Keluar dari kelas?','Anda kehilangan akses ke catatan dan proyek bersama di kelas ini.',async ()=>{
    await classrooms.leave(payload.row.id);
    return () => go('kelas');
  },'Keluar dari kelas'),
  'join':()=>dialog('Gabung kelas',field('Kode undangan','code','','required maxlength="36" autocomplete="off"'),async input=>{
    const id=await invitations.redeem(value(input,'code'));
    toast('Anda berhasil bergabung.');
    return () => go('ruang/' + id);
  },{label:'Gabung kelas'}),
  'invite':()=>dialog('Buat kode undangan',
    field('Masa berlaku (jam)','hours',72,'required min="1" max="720"','number')+field('Jumlah pengguna','uses',30,'required min="1" max="500"','number'),async input=>{
      const invite=await invitations.create(payload.row.id,number(input,'hours'),number(input,'uses'));
      return async () => {
        await reload();
        dialog('Kode undangan',`<div class="code-wrap"><code class="invite-code">${esc(invite.code)}</code><p class="muted">Bagikan kode ini kepada anggota baru. Salin sekarang untuk menggunakannya nanti.</p>${btn('Salin kode','copy-code','copy')}</div>`);
      };
    },{label:'Buat kode'}),
  'copy-code':async ()=>{ await navigator.clipboard.writeText($('.invite-code').textContent); toast('Kode disalin.'); },
  'revoke':el=>ask('Cabut kode undangan?','Mahasiswa baru tidak dapat bergabung menggunakan kode ini.',async ()=>{
    await invitations.revoke(el.dataset.id);
    return reload;
  },'Cabut kode'),
  'member':el=>{
    const row=payload.roster.find(item=>item.user_id===el.dataset.id);
    const options=[['member','Anggota'],['viewer','Pembaca'],['remove','Keluarkan dari kelas']];
    if (payload.role==='owner') options.splice(0,0,['admin','Admin'],['transfer','Jadikan pemilik']);
    dialog('Kelola anggota',`<p>${esc(row.profiles?.full_name)}</p>`+select('Peran','role',row.role,options),async input=>{
      const role=value(input,'role');
      const id=payload.row.id;
      if (role==='transfer') return () => ask('Pindahkan kepemilikan?','Anda akan menjadi admin setelah anggota ini menjadi pemilik.',async ()=>{
        await classrooms.transfer(id,row.user_id);
        return reload;
      },'Pindahkan');
      await classrooms.setRole(id,row.user_id,role==='remove' ? null : role);
      toast('Keanggotaan diperbarui.');
      return reload;
    });
  },
  'cover':()=>dialog('Unggah sampul',view.imagePicker(),async input=>{
    await classrooms.cover(payload.row.id,input.get('images'));
    return reload;
  },{label:'Unggah'}),
  'new-meeting':()=>scheduleForm(),
  'edit-meeting':()=>scheduleForm(payload.row),
  'remove-meeting':()=>ask('Hapus pertemuan?','Seluruh catatan dan foto di pertemuan ini akan dihapus.',async ()=>{
    const row=payload.row;
    await meetings.remove(row.id);
    return () => go(row.classroom_id ? 'ruang/' + row.classroom_id : 'kuliah/' + row.course_id);
  },'Hapus pertemuan'),
  'new-note':()=>noteForm(),
  'edit-note':()=>noteForm(payload.row),
  'remove-note':()=>ask('Hapus catatan?','Halaman catatan juga akan dilepas dari proyek PDF yang menggunakannya.',async ()=>{
    const row=payload.row;
    await notes.edit(row,{delete:true});
    return () => go('pertemuan/' + row.meeting_id);
  },'Hapus catatan'),
  'publish':async ()=>{ await notes.edit(payload.row,{publish:true}); toast('Catatan dipublikasikan.'); await reload(); },
  'favorites':()=>{ state.favorite=!state.favorite; state.pages.main=0; return reload(); },
  'star':async ()=>{ if (payload.favorite) await notes.unstar(payload.favorite.id); else await notes.star(payload.row.id); await reload(); },
  'add-pages':addPages,
  'editor':el=>editImage(payload.row,selectedPage(el.dataset.id),reload),
  'view-page':async el=>{
    const pg=selectedPage(el.dataset.id);
    const url=await signed('processed-scans',pg.processed_image_path);
    dialog('Pratinjau halaman',`<img src="${esc(url)}" alt="Foto catatan">`,null,{wide:true});
  },
  'download-page':async el=>{
    const pg=selectedPage(el.dataset.id);
    download(await readFile('processed-scans',pg.processed_image_path),'Scanify-halaman-' + pg.page_order + '.jpg');
  },
  'download-original':async el=>{
    const pg=selectedPage(el.dataset.id);
    const file=await readFile('original-scans',pg.original_image_path);
    download(file,'Scanify-asli-' + pg.page_order + '.' + pg.original_image_path.split('.').at(-1));
  },
  'move-page':async el=>{
    const { row }=payload;
    const order=row.note_pages.map(page=>page.id);
    const i=order.indexOf(el.dataset.id), j=i+Number(el.dataset.dir);
    if (i<0 || j<0 || j>=order.length) return;
    [order[i],order[j]]=[order[j],order[i]];
    await notes.reorder(row,order);
    await reload();
  },
  'remove-page':el=>ask('Hapus halaman?','Halaman ini akan dilepas dari catatan dan proyek PDF yang menggunakannya.',async ()=>{
    await notes.removePage(payload.row.id,selectedPage(el.dataset.id));
    return reload;
  },'Hapus halaman'),
  'edit-comment':el=>{
    const row=payload.comments.find(item=>item.id===el.dataset.id);
    dialog('Edit komentar',area('Komentar','content',row.content,3000),async input=>{ await notes.editComment(row.id,value(input,'content')); return reload; });
  },
  'remove-comment':el=>ask('Hapus komentar?','Komentar akan dihapus dari catatan ini.',async ()=>{
    await notes.removeComment(el.dataset.id);
    return reload;
  },'Hapus komentar'),
  'new-pdf':async ()=>{
    const member=await data(list('classroom_members','role,classrooms(id,name,is_archived)').eq('user_id',state.user.id).neq('role','viewer').limit(1000));
    const options=[['','Proyek pribadi'],...member.filter(item=>item.classrooms && !item.classrooms.is_archived).map(item=>[item.classrooms.id,item.classrooms.name])];
    dialog('Buat proyek PDF',field('Nama proyek','title','','required maxlength="150"')+select('Ruang proyek','classroom','',options),async input=>{
      let row=await pdf.create(value(input,'title'),optional(input,'classroom'));
      try {
        row=await pdf.save(row,{ ...row,page_size:state.prefs.default_pdf_page_size,image_quality:state.prefs.default_image_quality },[]);
      } catch(err) { toast(message(err),true); }
      return () => go('proyek/' + row.id);
    },{label:'Buat proyek'});
  },
  'put-pdf':el=>{
    const item=payload.candidates.find(row=>row.id===el.dataset.id);
    if (state.draft.pages.length>=100) throw Error('Maksimum 100 halaman per proyek.');
    pdfDraftValues();
    state.draft.pages.push({id:item.id,title:item.notes.title,order:item.page_order,thumbnail:item.thumbnail_path});
    state.draft.dirty=true;
    repaintPdf();
  },
  'take-pdf':el=>{
    pdfDraftValues();
    state.draft.pages=state.draft.pages.filter(page=>page.id!==el.dataset.id);
    state.draft.dirty=true;
    repaintPdf();
  },
  'move-pdf':el=>movePdf(el.dataset.id,Number(el.dataset.dir)),
  'remove-pdf':()=>ask('Hapus proyek PDF?','Riwayat ekspor proyek ini juga akan dihapus.',async ()=>{
    await pdf.remove(payload.row.id);
    return () => go('pdf');
  },'Hapus proyek'),
  'export-pdf':()=>{
    if (state.draft.dirty) throw Error('Simpan perubahan proyek sebelum mengekspor.');
    const { row,canEdit }=payload;
    dialog('Ekspor PDF',`<p>${esc(row.title)} · ${row.pages.length} halaman</p>${progressMarkup('Menyiapkan PDF')}`,async ()=>{
      const result=await pdf.export(row,progress,canEdit);
      download(result.file,result.filename);
      toast('PDF berhasil dibuat.');
      return reload;
    },{label:'Buat dan unduh PDF'});
  },
  'existing-pdf':async el=>{
    const item=payload.exports.find(row=>row.id===el.dataset.id);
    download(await readFile('pdf-exports',item.file_path),item.file_name);
  },
  'read-notification':async el=>{ await notifications.mark(el.dataset.id); await reload(); },
  'avatar':()=>dialog('Ganti foto profil',view.imagePicker(),async input=>{
    await profile.avatar(input.get('images'));
    state.profile=null;
    return reload;
  },{label:'Unggah foto'}),
  'backup':async ()=>{ await backupPersonal(state.user.id,state.prefs,progress); toast('Cadangan JSON siap diunduh.'); },
  'import-file':()=>dialog('Pilih cadangan JSON',field('Berkas cadangan','backup','','required accept=".json,application/json"','file'),async input=>{
    const file=input.get('backup');
    if (file.size>200*1048576) throw Error('Ukuran cadangan maksimum 200 MB.');
    const backup=parseBackup(await file.text());
    return () => importConfirm(backup);
  },{label:'Periksa cadangan'}),
  'import-local':()=>{
    const backup=localLegacy();
    if (!backup) throw Error('Data versi lama tidak ditemukan di alamat web ini. Ekspor JSON dari aplikasi lama, lalu pilih Impor cadangan JSON.');
    importConfirm(backup);
  },
  'password':()=>dialog('Ubah kata sandi',field('Kata sandi saat ini','current','','required autocomplete="current-password"','password')+
    field('Kata sandi baru','password','','required minlength="8" maxlength="72" autocomplete="new-password"','password'),async input=>{
      await auth.login(state.user.email,password(input,'current'));
      await auth.password(password(input));
      toast('Kata sandi diperbarui.');
    }),
  'logout':async ()=>{ await auth.logout(); setUser(null); state.authMode='login'; await go('beranda'); },
};
document.addEventListener('click',async event=>{
  const el=event.target.closest('button[data-click]');
  const action=actions[el?.dataset.click];
  if (!action || el.disabled) return;
  el.disabled=true;
  try { await action(el); } catch(err) { toast(message(err),true); } finally { el.disabled=false; }
});
document.addEventListener('submit',async event=>{
  const form=event.target;
  if (form.id==='dialog-form') return;
  event.preventDefault();
  const input=new FormData(form);
  const button=$('button[type=submit]',form);
  if (button) button.disabled=true;
  try {
    switch (form.id) {
      case 'auth-form': await authenticate(form); break;
      case 'global-search':
        state.favorite=false; state.search=value(input,'search'); state.carrySearch=true; state.pages.main=0;
        await go('catatan'); break;
      case 'local-search': state.search=value(input,'search'); state.pages.main=0; await reload(); break;
      case 'comment-form': await notes.comment(payload.row.id,value(input,'comment')); await reload(); break;
      case 'profile-form':
        await profile.save(state.user.id,{ full_name:value(input,'full_name'),username:optional(input,'username'),
          university:optional(input,'university'),study_program:optional(input,'study_program') });
        state.profile=null; toast('Profil diperbarui.'); await reload(); break;
      case 'prefs-form':
        state.prefs=await settings.save(state.user.id,{ theme:value(input,'theme'),default_image_quality:number(input,'default_image_quality'),
          default_pdf_page_size:value(input,'default_pdf_page_size'),notification_preferences:{ classroom:input.has('classroom') } });
        document.documentElement.dataset.theme=state.prefs.theme;
        toast('Preferensi tersimpan.'); await reload(); break;
      case 'pdf-form': {
        pdfDraftValues();
        await pdf.save({ ...payload.row,version:state.draft.version },state.draft.values,state.draft.pages.map(pg=>pg.id));
        state.draft=null; toast('Proyek disimpan.'); await reload(); break;
      }
    }
  } catch(err) {
    const alert=$('.form-error',form);
    if (alert) { alert.hidden=false; alert.textContent=message(err); } else toast(message(err),true);
  } finally { if (button) button.disabled=false; }
});
document.addEventListener('input',event=>{
  if (event.target.form?.id==='pdf-form') state.draft.dirty=true;
});
document.addEventListener('dragstart',event=>{
  const row=event.target.closest('.pdf-row[draggable="true"]');
  if (!row) return;
  dragId=row.dataset.pageId;
  event.dataTransfer.setData('text/plain',dragId);
  row.classList.add('dragging');
});
document.addEventListener('dragover',event=>{ if (dragId && event.target.closest('.pdf-row')) event.preventDefault(); });
document.addEventListener('drop',event=>{
  const row=event.target.closest('.pdf-row');
  if (dragId && row) { event.preventDefault(); movePdf(dragId,0,row.dataset.pageId); }
  dragId=null;
});
document.addEventListener('dragend',()=>{ dragId=null; $('.dragging')?.classList.remove('dragging'); });
window.addEventListener('hashchange',routeChanged);
document.addEventListener('visibilitychange',()=>{ if (!document.hidden) liveChange(); });

async function start() {
  if (!supabase) {
    root.innerHTML=`<main class="content">${brand()}${empty('cloud','Supabase belum dikonfigurasi','Isi URL dan kunci publik pada konfigurasi, lalu buat ulang build Scanify.')}</main>`;
    return;
  }
  const params=new URLSearchParams(location.search);
  const token=params.get('token_hash'), type=params.get('type');
  if (token && ['email','recovery'].includes(type)) {
    history.replaceState(null,'',location.pathname);
    try {
      const result=await auth.verify(token,type);
      setUser(result.user);
      if (type==='recovery') state.authMode='recover';
      else toast('Email terkonfirmasi.');
    } catch(err) { state.info={text:message(err),error:true}; }
  } else {
    const { session }=await auth.session();
    setUser(session?.user ?? null);
  }
  authReady=true;
  auth.subscribe((event,session)=>{
    setTimeout(()=>{
      if (event==='PASSWORD_RECOVERY') { state.authMode='recover'; setUser(session.user); routeChanged(); }
      else if (state.user?.id!==session?.user?.id && event!=='INITIAL_SESSION') { setUser(session?.user ?? null); routeChanged(); }
    },0);
  });
  await routeChanged();
}
start().catch(error=>{
  root.innerHTML=`<main class="content">${brand()}${empty('cloud','Scanify belum dapat dibuka',message(error),link('Coba lagi','/'))}</main>`;
});
