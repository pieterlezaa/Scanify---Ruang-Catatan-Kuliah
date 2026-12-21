import { $, btn, dialog, esc, field, select, bytes, progress, progressMarkup, toast } from './ui.js';
import { bitmap, imageOutput, paint, scaled, encode } from './image.js';
import { readFile } from './services/storageService.js';
import { notes } from './services/noteService.js';

export async function editImage(note, page, done) {
  const input = await bitmap(await readFile('processed-scans', page.processed_image_path));
  const original = scaled(input,1800);
  input.close();
  const base = { rotation:0, brightness:0, contrast:0, filter:'original', quality:page.compression_quality || 82, crop:null };
  let settings = { ...base };
  let source = original;
  let selection = null;
  let cropStart = null;
  let estimate = 0;
  let cropHistory = [];
  const contents = `<div class="toolbar">${btn('Putar 90°','editor-rotate','rotate','small')}${btn('Pangkas','editor-crop','crop','small')}
    ${btn('Terapkan potongan','editor-apply','','small','disabled')}${btn('Atur ulang','editor-reset','','small')}</div>
    <div class="editor"><div class="editor-stage"><div class="editor-sheet"><canvas id="canvas-image" aria-label="Pratinjau hasil edit"></canvas><canvas id="canvas-selection" class="editor-overlay" hidden></canvas></div></div>
    <div class="editor-tools">${select('Filter','filter','original',[['original','Warna asli'],['grayscale','Skala abu-abu'],['bw','Hitam putih adaptif']])}
    ${field('Kecerahan','brightness',0,'min="-80" max="80"','range')}${field('Kontras','contrast',0,'min="-80" max="80"','range')}
    ${field('Kualitas JPEG (%)','quality',base.quality,'min="35" max="98"','range')}
    <p class="muted">Ukuran tersimpan ${esc(bytes(page.processed_file_size))} · Hasil <b id="estimate">—</b></p></div></div>${progressMarkup('Mengunggah perubahan')}`;
  dialog('Edit foto catatan',contents,async () => {
    const display = $('#canvas-image');
    const images = await imageOutput(display,settings.quality);
    const processing = { ...settings, crops:cropHistory, previous:page.processing_settings?.quality ?? null };
    await notes.savePage(note.id,images,processing,page,progress);
    toast('Perubahan gambar disimpan.');
    return done;
  },{ label:'Simpan gambar', wide:true, after(form) {
    const display = $('#canvas-image',form);
    const overlay = $('#canvas-selection',form);
    const apply = $('[data-click=editor-apply]',form);
    const coords = event => {
      const box = overlay.getBoundingClientRect();
      return [Math.max(0,Math.min(overlay.width,Math.round((event.clientX-box.left)*overlay.width/box.width))),
        Math.max(0,Math.min(overlay.height,Math.round((event.clientY-box.top)*overlay.height/box.height)))];
    };
    function drawSelection() {
      const ctx = overlay.getContext('2d');
      ctx.clearRect(0,0,overlay.width,overlay.height);
      if (!selection) return;
      const {x,y,w,h} = selection;
      ctx.fillStyle = '#17234480';
      ctx.fillRect(0,0,overlay.width,overlay.height);
      ctx.clearRect(x,y,w,h);
      ctx.strokeStyle = '#3e6afc';
      ctx.lineWidth = Math.max(2,overlay.width/375);
      ctx.strokeRect(x,y,w,h);
    }
    function redraw() {
      paint(display,source,settings);
      overlay.width = display.width;
      overlay.height = display.height;
      drawSelection();
      clearTimeout(estimate);
      estimate = setTimeout(async () => { $('#estimate',form).textContent = bytes((await encode(display,settings.quality)).size); },120);
    }
    form.addEventListener('input',event => {
      const {name,value} = event.target;
      if (!['filter','brightness','contrast','quality'].includes(name)) return;
      settings[name] = name === 'filter' ? value : Number(value);
      selection = null;
      apply.disabled = true;
      redraw();
    });
    overlay.addEventListener('pointerdown',event => {
      cropStart = coords(event);
      overlay.setPointerCapture(event.pointerId);
      selection = null;
    });
    overlay.addEventListener('pointermove',event => {
      if (!cropStart) return;
      const [x,y] = coords(event), [a,b] = cropStart;
      selection = { x:Math.min(x,a), y:Math.min(y,b), w:Math.abs(x-a), h:Math.abs(y-b) };
      drawSelection();
    });
    overlay.addEventListener('pointerup',() => {
      cropStart = null;
      apply.disabled = !selection || selection.w < 10 || selection.h < 10;
    });
    overlay.addEventListener('pointercancel',() => { cropStart = null; });
    form.addEventListener('click',event => {
      const action = event.target.closest('button')?.dataset.click;
      if (action === 'editor-rotate') {
        settings.rotation = (settings.rotation + 90) % 360;
        selection = null;
        apply.disabled = true;
      } else if (action === 'editor-crop') {
        overlay.hidden = !overlay.hidden;
        selection = null;
        apply.disabled = true;
      } else if (action === 'editor-apply' && selection) {
        const leftover = { ...settings, crop:selection };
        const next = document.createElement('canvas');
        paint(next,source,leftover);
        cropHistory.push(leftover);
        source = next;
        settings = { ...base, quality:settings.quality };
        form.elements.brightness.value = 0;
        form.elements.contrast.value = 0;
        form.elements.filter.value = 'original';
        overlay.hidden = true;
        selection = null;
        apply.disabled = true;
      } else if (action === 'editor-reset') {
        source = original;
        settings = { ...base };
        cropHistory = [];
        selection = null;
        overlay.hidden = true;
        apply.disabled = true;
        form.elements.brightness.value = 0;
        form.elements.contrast.value = 0;
        form.elements.quality.value = base.quality;
        form.elements.filter.value = 'original';
      } else return;
      redraw();
    });
    redraw();
  }});
}
