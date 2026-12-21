import { icon } from './icons.js';
import { pageSize } from './services/supabaseClient.js';
export { icon };

export const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' })[char]);
export const $ = (query, scope = document) => scope.querySelector(query);
export const date = value => value ? new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium' }).format(new Date(value)) : '—';
export const bytes = value => value == null ? '—' : new Intl.NumberFormat('id-ID', { maximumFractionDigits: 1 }).format(value >= 1048576 ? value / 1048576 : value >= 1024 ? value / 1024 : value) + (value >= 1048576 ? ' MB' : value >= 1024 ? ' KB' : ' B');
export const roles = { owner:'Pemilik', admin:'Admin', member:'Anggota', viewer:'Pembaca' };
export const initials = name => String(name || 'S').trim().split(/\s+/).slice(0,2).map(x => x[0]?.toUpperCase()).join('');
export const btn = (label, action, symbol = '', variant = '', attrs = '') =>
  `<button type="button" class="button ${variant}" data-click="${esc(action)}" ${attrs}>${symbol ? icon(symbol) : ''}${esc(label)}</button>`;
export const link = (label, href, symbol = '', variant = '') =>
  `<a class="button ${variant}" href="${esc(href)}">${symbol ? icon(symbol) : ''}${esc(label)}</a>`;
export const iconButton = (name, label, action, attrs = '') =>
  `<button type="button" class="icon-button" data-click="${esc(action)}" aria-label="${esc(label)}" title="${esc(label)}" ${attrs}>${icon(name)}</button>`;
export const brand = () => `<a href="#/beranda" class="brand"><span>${icon('layers')}</span><strong>Scanify</strong></a>`;
export const field = (label, name, value = '', attrs = '', type = 'text') =>
  `<label class="field"><span>${esc(label)}</span><input type="${type}" name="${name}" value="${esc(value)}" ${attrs}></label>`;
export const area = (label, name, value = '', max = 2000) =>
  `<label class="field"><span>${esc(label)}</span><textarea name="${name}" rows="3" maxlength="${max}">${esc(value)}</textarea></label>`;
export const select = (label, name, row, choices, attrs = '') =>
  `<label class="field"><span>${esc(label)}</span><select name="${name}" ${attrs}>${choices.map(([id,label]) => `<option value="${esc(id)}" ${String(id) === String(row) ? 'selected' : ''}>${esc(label)}</option>`).join('')}</select></label>`;
export const check = (label, name, active) => `<label class="check"><input type="checkbox" name="${name}" ${active ? 'checked' : ''}> ${esc(label)}</label>`;
export const tableRow = (body, controls = '') => `<div class="list-row"><div>${body}</div><div class="row-actions">${controls}</div></div>`;
export const empty = (name, title, desc, action = '') => `<div class="empty"><div class="tile">${icon(name)}</div><h3>${esc(title)}</h3><p>${esc(desc)}</p>${action}</div>`;
export const sectionHead = (title, action = '', subtitle = '') => `<div class="section-head"><div><h2>${esc(title)}</h2>${subtitle ? '<p>' + esc(subtitle) + '</p>' : ''}</div>${action}</div>`;
export const panel = (title, body, action = '') => `<section class="panel">${sectionHead(title,action)}${body}</section>`;
export const crumb = (href, label, tail) => `<nav class="crumb" aria-label="Jejak halaman"><a href="${esc(href)}">${esc(label)}</a><span>›</span><span>${esc(tail)}</span></nav>`;
export const media = (bucket, path, alt = '', css = '') => path
  ? `<img class="${css}" alt="${esc(alt)}" loading="lazy" data-file="${esc(path)}" data-bucket="${bucket}">` : '';
export const pagination = (key, page, count) => page || count >= pageSize ? `<div class="pagination">${btn('Sebelumnya','pager','', 'small',`data-key="${key}" data-page="${page - 1}" ${page ? '' : 'disabled'}`)}<span>Halaman ${page + 1}</span>${btn('Berikutnya','pager','', 'small',`data-key="${key}" data-page="${page + 1}" ${count >= pageSize ? '' : 'disabled'}`)}</div>` : '';
export const progressMarkup = label => `<div class="progress-box" data-progress-box hidden><label>${esc(label)} <span data-pct>0%</span><progress max="100" value="0"></progress></label></div>`;
export function progress(fraction, text) {
  const block = $('[data-progress-box]', $('#dialog')) || $('[data-progress-box]');
  if (!block) return;
  block.hidden = false;
  const value = Math.max(0,Math.min(100,Math.round(fraction * 100)));
  $('progress',block).value = value;
  $('[data-pct]',block).textContent = text || value + '%';
}
export function toast(content, error = false) {
  const element = document.createElement('div');
  element.className = error ? 'toast error' : 'toast';
  element.textContent = content;
  $('#toasts').append(element);
  setTimeout(() => element.remove(), error ? 8500 : 4500);
}
const errorMessages = {
  'Invalid login credentials':'Email atau kata sandi salah.',
  'Email not confirmed':'Konfirmasi alamat email sebelum masuk.',
  'User already registered':'Email sudah terdaftar.',
  'Email rate limit exceeded':'Batas pengiriman email tercapai. Coba lagi nanti.',
  'Password should be at least 8 characters.':'Kata sandi harus memiliki setidaknya 8 karakter.',
  'Email link is invalid or has expired':'Tautan email tidak valid atau kedaluwarsa.',
  'New password should be different from the old password.':'Gunakan kata sandi baru yang berbeda.',
  'Failed to fetch':'Koneksi ke layanan Scanify terputus. Coba lagi.',
  'Load failed':'Koneksi ke layanan Scanify terputus. Coba lagi.',
};
export function message(error) {
  if (error?.code === '23505') return 'Data dengan nama pengguna atau nomor pertemuan tersebut sudah ada.';
  if (error?.code === '42501') return 'Anda tidak memiliki izin untuk tindakan ini.';
  if (error?.code === 'PGRST116') return 'Data tidak ditemukan atau izin Anda sudah berubah.';
  if (error?.code === '23514') return 'Ada data yang tidak sesuai batas. Periksa isian Anda.';
  if (error?.code === '23503') return 'Data yang terkait sudah berubah. Muat ulang halaman.';
  return errorMessages[error?.message] || error?.message || 'Terjadi kesalahan. Coba lagi.';
}
export function dialog(title, body, handler, { label = 'Simpan', wide = false, after } = {}) {
  const target = $('#dialog');
  if (target.open) target.close();
  target.className = wide ? 'wide' : '';
  target.innerHTML = `<form id="dialog-form"><div class="dialog-head"><h2>${esc(title)}</h2>${iconButton('close','Tutup','close')}</div><div class="dialog-body">${body}<p class="form-error" role="alert" hidden></p></div><div class="dialog-footer">${btn(handler ? 'Batal' : 'Tutup','close')}${handler ? `<button type="submit" class="button primary">${esc(label)}</button>` : ''}</div></form>`;
  const form = $('form',target);
  let pending = false;
  target.oncancel = event => { if (pending) event.preventDefault(); };
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (pending || !handler) return;
    pending = true;
    const submit = $('button[type=submit]',form);
    const alert = $('.form-error',form);
    const close = form.querySelectorAll('[data-click="close"]');
    submit.disabled = true;
    close.forEach(button => button.disabled = true);
    alert.hidden = true;
    try {
      const finish = await handler(new FormData(form),form);
      if (typeof finish === 'function') { target.close(); await finish(); }
      else if (finish !== false) target.close();
    } catch (error) {
      alert.textContent = message(error);
      alert.hidden = false;
    } finally {
      pending = false;
      submit.disabled = false;
      close.forEach(button => button.disabled = false);
    }
  });
  target.showModal();
  after?.(form);
}
export function ask(title, copy, run, label = 'Lanjutkan') {
  dialog(title, `<p class="dialog-copy">${esc(copy)}</p>`,run,{label});
}
