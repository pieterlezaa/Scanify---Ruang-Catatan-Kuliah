import { add, data, list, range, remove, rpc } from './supabaseClient.js';
import { withUploads, readFile } from './storageService.js';
import { prepareImage } from '../image.js';

export const pdf = {
  list: (page = 0) => data(range(list('pdf_projects', '*,classrooms(name)').order('updated_at', { ascending: false }).order('id'), page)),
  async read(id) {
    const item = await data(list('pdf_projects').eq('id', id).maybeSingle());
    if (!item) return null;
    item.pages = await data(list('pdf_project_pages', '*,note_pages!inner(*,notes(title))').eq('project_id', id).order('page_order').limit(100));
    return item;
  },
  create: (title, classroom_id) => add('pdf_projects', { title, classroom_id }),
  remove: id => remove('pdf_projects', id),
  save: (project, values, p_pages) => rpc('save_pdf_project', {
    p_project: project.id, p_version: project.version, p_title: values.title, p_page_size: values.page_size,
    p_orientation: values.orientation, p_margin: values.margin, p_quality: values.image_quality,
    p_description: values.description, p_pages,
  }),
  async candidates(classroom, page = 0) {
    let q = list('note_pages', 'id,page_order,thumbnail_path,notes!inner(title,status,meetings!inner(classroom_id))').eq('notes.status', 'ready');
    q = classroom ? q.eq('notes.meetings.classroom_id', classroom) : q.is('notes.meetings.classroom_id', null);
    return data(range(q.order('created_at', { ascending: false }).order('id'), page));
  },
  exports: (id, page = 0) => data(range(list('pdf_exports').eq('project_id', id).order('created_at', { ascending: false }).order('id'), page)),
  async export(project, progress = () => {}, save = true) {
    if (!project.pages.length) throw Error('Pilih halaman yang akan diekspor.');
    const { jsPDF } = await import('jspdf');
    const doc = new jsPDF({ format: project.page_size, orientation: project.orientation, unit: 'mm', compress: true });
    for (const [i, entry] of project.pages.entries()) {
      if (i > 0) doc.addPage();
      const source = await readFile('processed-scans', entry.note_pages.processed_image_path);
      const img = await prepareImage(source, project.image_quality, false);
      const jpeg = new Uint8Array(await img.processed.arrayBuffer());
      const w = doc.internal.pageSize.getWidth(), h = doc.internal.pageSize.getHeight();
      const scale = Math.min((w - 2 * project.margin) / img.width, (h - 2 * project.margin) / img.height);
      const width = img.width * scale, height = img.height * scale;
      doc.addImage(jpeg, 'JPEG', (w - width) / 2, (h - height) / 2, width, height);
      progress(0.75 * (i + 1) / project.pages.length);
    }
    const file = doc.output('blob');
    const filename = project.title.replace(/[\\/:*?"<>|\x00-\x1f]/g, '-').slice(0, 140) + '.pdf';
    if (save) await withUploads([['pdf-exports', file]], ([path]) => rpc('record_export', {
      p_project: project.id, p_version: project.version, p_file: path, p_name: filename, p_count: project.pages.length,
    }), fraction => progress(.75 + .25 * fraction));
    return { file, filename };
  },
};
