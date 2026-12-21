import { data, list, rpc } from './supabaseClient.js';
import { download, edge, readFile, withUploads } from './storageService.js';
import { imageOutput, bitmap, scaled } from '../image.js';
import { settings } from './settingsService.js';

export const legacyKey = 'scanify-singleuser-v1';
export function localLegacy() {
  const content = localStorage.getItem(legacyKey);
  return content ? parseBackup(content) : null;
}
export function parseBackup(content) {
  const value = JSON.parse(content);
  if (![1, 2, undefined].includes(value?.version) || !Array.isArray(value.workspaces) || !Array.isArray(value.notes)) {
    throw Error('Format cadangan Scanify tidak dikenali.');
  }
  if (value.workspaces.length > 1000 || value.notes.length > 3000) throw Error('Cadangan memuat terlalu banyak catatan.');
  return value;
}
const clean = (v, len, fallback = '') => typeof v === 'string' ? v.trim().slice(0, len) || fallback : fallback;
const sourceKey = v => {
  if (typeof v !== 'string' || !v.length || v.length > 160) throw Error('ID pada cadangan tidak valid.');
  return v;
};
function timestamp(input) {
  const date = input ? new Date(input) : new Date();
  return Number.isNaN(date.valueOf()) ? null : date.toISOString();
}
function incoming(origin) {
  const match = typeof origin === 'string' && origin.match(/^data:(image\/(jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
  if (!match || match[3].length > 22_000_000) throw Error('Gambar di cadangan tidak valid.');
  const content = Uint8Array.from(atob(match[3]), char => char.charCodeAt(0));
  return new Blob([content], { type: match[1] });
}
function encoded(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}
const quality = input => Number.isInteger(input) && input >= 35 && input <= 98 ? input : 82;
const validSize = size => ['a4', 'a5', 'letter'].includes(size) ? size : 'a4';

async function importImage(row, save) {
  const image = incoming(row.data);
  const original = row.original ? incoming(row.original) : null;
  const source = await bitmap(image);
  const q = quality(row.settings?.quality ?? row.quality);
  let result;
  try {
    result = await imageOutput(scaled(source, 1800), q, original);
    if (image.type === 'image/jpeg') result.processed = image;
  } finally { source.close(); }
  const files = [['processed-scans', result.processed], ['thumbnails', result.thumb]];
  if (original) files.push(['original-scans', original]);
  let paths;
  const id = await withUploads(files, async ([processed, thumb, sourcePath]) => {
    paths = [processed, thumb, sourcePath].filter(Boolean);
    return save({
      p_original: sourcePath ?? null, p_processed: processed, p_thumbnail: thumb, p_width: result.width,
      p_height: result.height, p_quality: q, p_rotation: [0,90,180,270].includes(row.rotation) ? row.rotation : 0,
      p_filter: ['original','grayscale','bw'].includes(row.filter) ? row.filter : 'original',
      p_settings: row.settings && typeof row.settings === 'object' ? row.settings : {},
      p_legacy_size: Number.isInteger(row.originalSize) ? row.originalSize : null,
    });
  });
  // A concurrent import may already have claimed the same legacy ID.
  await edge('discard', { paths }).catch(() => {});
  return id;
}
export async function importBackup(value, user, onProgress) {
  const catalog = new Map(), workspaces = new Map(), pageIds = new Map();
  const failures = [];
  let completed = 0, imported = 0, skipped = 0;
  const projects = Array.isArray(value.projects) ? value.projects : [];
  const sourceCourses = Array.isArray(value.courses) ? value.courses : [];
  const total = sourceCourses.length + value.workspaces.length + value.notes.length + projects.length;
  const step = async (label, action) => {
    onProgress(completed, total, label);
    try { if (await action()) imported++; else skipped++; }
    catch (error) { failures.push(label + ' — ' + error.message); }
    completed++;
    onProgress(completed, total, label);
  };
  for (const course of sourceCourses) await step(clean(course.name,120,'Mata kuliah'), async () => {
    const id = await rpc('import_course', {
      p_key: sourceKey(course.id), p_name: clean(course.name,120,'Mata kuliah'), p_course_code: clean(course.course_code,30),
      p_lecturer: clean(course.lecturer,120), p_description: clean(course.description,2000),
      p_color: /^#[0-9a-f]{6}$/i.test(course.color) ? course.color : null, p_created: timestamp(course.created_at),
    });
    catalog.set(course.id,id);
    return true;
  });
  for (const space of value.workspaces) await step(clean(space.name || space.title,120,'Pertemuan'), async () => {
    const number = Number.isInteger(space.meeting) && space.meeting >= 1 && space.meeting <= 999 ? space.meeting : 1;
    const id = space.courseId ? await rpc('import_meeting', {
      p_key: sourceKey(space.id), p_course: catalog.get(space.courseId), p_title: clean(space.title,150,'Pertemuan ' + number),
      p_number: number, p_date: space.meeting_date ?? null, p_description: clean(space.description,2000),
    }) : await rpc('import_workspace', {
      p_key: sourceKey(space.id), p_name: clean(space.name,120,'Mata kuliah'), p_number: number, p_date: timestamp(space.createdAt),
    });
    workspaces.set(space.id,id);
    return true;
  });
  for (const note of value.notes) await step(clean(note.title,150,'Catatan'), async () => {
    const key = sourceKey(note.id);
    const meeting = workspaces.get(note.workspaceId);
    if (!meeting) throw Error('Pertemuan asal tidak tersedia.');
    const metadata = { p_key: key, p_meeting: meeting, p_title: clean(note.title,150,'Catatan'), p_date: timestamp(note.createdAt), p_description: clean(note.description,2000) };
    const existing = await rpc('import_lookup', { p_kind: 'note', p_key: key });
    if (!Array.isArray(note.pages)) {
      const id = existing || await importImage(note, args => rpc('import_note', { ...metadata, ...args }));
      const first = await data(list('note_pages','id').eq('note_id',id).order('page_order').limit(1).maybeSingle());
      if (first) pageIds.set(key,first.id);
      return !existing;
    }
    if (note.pages.length > 100) throw Error('Catatan memuat lebih dari 100 halaman.');
    const id = existing || await rpc('import_empty_note', metadata);
    let newPage = false;
    for (const row of note.pages) {
      const rowKey = sourceKey(row.id);
      const old = await rpc('import_lookup', { p_kind: 'page', p_key: rowKey });
      const pg = old || await importImage(row, args => rpc('import_page', { ...args, p_key: rowKey, p_note: id }));
      pageIds.set(rowKey,pg);
      newPage ||= !old;
    }
    return !existing || newPage;
  });
  for (const project of projects) await step(clean(project.title,150,'Proyek PDF'), async () => {
    const key = sourceKey(project.id);
    if (await rpc('import_lookup', { p_kind: 'project', p_key: key })) return false;
    const selection = (project.pageIds ?? project.noteIds ?? []).map(id => pageIds.get(id));
    if (selection.some(id => !id)) throw Error('Sebagian halaman proyek belum berhasil diimpor.');
    await rpc('import_project', {
      p_key: key, p_title: clean(project.title,150,'Proyek PDF'), p_size: validSize(project.page_size),
      p_orientation: project.orientation === 'landscape' ? 'landscape' : 'portrait',
      p_margin: Number.isInteger(project.margin) && project.margin >= 0 && project.margin <= 35 ? project.margin : 10,
      p_quality: quality(project.image_quality), p_pages: selection,
    });
    return true;
  });
  if (value.settings && typeof value.settings === 'object') {
    const s = value.settings;
    await settings.save(user, {
      theme: ['light','dark','system'].includes(s.theme) ? s.theme : 'system', default_image_quality: quality(s.default_image_quality),
      default_pdf_page_size: validSize(s.default_pdf_page_size), notification_preferences: { classroom: s.notification_preferences?.classroom !== false },
    });
  }
  return { imported, skipped, failures };
}

async function all(query) {
  const rows = [];
  for (let from = 0; ; from += 100) {
    const batch = await data(query().order('id').range(from, from + 99));
    rows.push(...batch);
    if (batch.length < 100) return rows;
  }
}
export async function backupPersonal(user, preferences, progress) {
  const [courses, meetings, notes, projects] = await Promise.all([
    all(() => list('courses').eq('owner_id', user)),
    all(() => list('meetings').is('classroom_id', null)),
    all(() => list('notes','*,meetings!inner(classroom_id)').is('meetings.classroom_id',null)),
    all(() => list('pdf_projects').is('classroom_id',null).eq('owner_id',user)),
  ]);
  const output = {
    version: 2, courses, workspaces: meetings.map(row => ({ ...row, courseId: row.course_id, meeting: row.meeting_number })),
    notes: [], projects: [], settings: preferences,
  };
  for (const [index,note] of notes.entries()) {
    const pages = await data(list('note_pages').eq('note_id',note.id).order('page_order').limit(100));
    const entry = { id: note.id, title: note.title, description: note.description, createdAt: note.created_at, workspaceId: note.meeting_id, pages: [] };
    for (const row of pages) {
      entry.pages.push({
        id: row.id, data: await encoded(await readFile('processed-scans', row.processed_image_path)),
        original: row.original_image_path ? await encoded(await readFile('original-scans',row.original_image_path)) : null,
        filter: row.filter_type, rotation: row.rotation, settings: row.processing_settings,
        quality: row.compression_quality, originalSize: row.original_file_size,
      });
    }
    output.notes.push(entry);
    progress((index + 1) / Math.max(1,notes.length));
  }
  for (const project of projects) {
    const pages = await data(list('pdf_project_pages','note_page_id').eq('project_id',project.id).order('page_order'));
    output.projects.push({ ...project, pageIds: pages.map(row => row.note_page_id) });
  }
  download(new Blob([JSON.stringify(output)], { type: 'application/json' }), 'Scanify-Cadangan.json');
}
