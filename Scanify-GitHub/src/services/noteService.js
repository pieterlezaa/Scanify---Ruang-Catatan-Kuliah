import { add, data, list, range, remove, rpc, searchPattern, supabase, update } from './supabaseClient.js';
import { withUploads } from './storageService.js';
const cardColumns = '*,meetings(title,course_id,classroom_id,courses(name),classrooms(name)),note_pages(id,thumbnail_path,page_order)';
export const notes = {
  list: ({ page = 0, search = '', meeting, favorite = false } = {}) => {
    let q = list('notes', favorite ? cardColumns + ',favorites!inner(id)' : cardColumns).ilike('title', searchPattern(search));
    if (meeting) q = q.eq('meeting_id', meeting);
    return data(range(q.order('created_at', { ascending: false }).order('id'), page));
  },
  async read(id) {
    const note = await data(list('notes', '*,meetings(*)').eq('id', id).maybeSingle());
    if (note) note.note_pages = await data(list('note_pages').eq('note_id', id).order('page_order').limit(100));
    return note;
  },
  create: (meeting_id, title, description, status = 'ready') => add('notes', { meeting_id, title, description, status }),
  edit: (note, patch = {}) => rpc('update_note', {
    p_id: note.id, p_version: note.version, p_title: patch.title ?? note.title, p_description: patch.description ?? note.description,
    p_delete: patch.delete ?? false, p_publish: patch.publish ?? false,
  }),
  reorder: (note, pages) => rpc('reorder_note_pages', { p_note: note.id, p_version: note.version, p_pages: pages }),
  async savePage(note, images, settings, page, progress) {
    const files = [['processed-scans', images.processed], ['thumbnails', images.thumb]];
    if (images.original && !page) files.push(['original-scans', images.original]);
    return withUploads(files, ([processed, thumb, original]) => rpc('save_note_page', {
      p_note: note, p_page: page?.id ?? null, p_version: page?.version ?? null, p_original: original ?? null,
      p_processed: processed, p_thumbnail: thumb, p_width: images.width, p_height: images.height,
      p_quality: settings.quality, p_rotation: settings.rotation ?? 0, p_filter: settings.filter ?? 'original', p_settings: settings,
    }), progress);
  },
  removePage: (id, page) => rpc('remove_note_page', { p_note: id, p_page: page.id, p_version: page.version }),
  comments: (id, page = 0) => data(range(list('comments', '*,profiles(full_name)').eq('note_id', id).order('created_at', { ascending: false }).order('id'), page)),
  comment: (note_id, content) => add('comments', { note_id, content }),
  editComment: (id, content) => update('comments', id, { content }),
  removeComment: id => remove('comments', id),
  favorite: note_id => data(list('favorites').eq('note_id', note_id).maybeSingle()),
  star: note_id => add('favorites', { note_id }),
  unstar: id => remove('favorites', id),
  async count(status = 'ready') {
    const { count, error } = await supabase.from('notes').select('id', { count: 'exact', head: true }).eq('status', status);
    if (error) throw error;
    return count;
  },
};
