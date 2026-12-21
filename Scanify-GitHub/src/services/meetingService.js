import { add, data, list, range, remove, update } from './supabaseClient.js';
export const meetings = {
  list: (type, id, page = 0) => data(range(list('meetings').eq(type === 'class' ? 'classroom_id' : 'course_id', id).order('meeting_number'), page)),
  read: id => data(list('meetings').eq('id', id).maybeSingle()),
  create: values => add('meetings', values),
  save: (id, values) => update('meetings', id, values),
  remove: id => remove('meetings', id),
};
