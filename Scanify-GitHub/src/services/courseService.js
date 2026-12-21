import { add, data, list, range, remove, searchPattern, update } from './supabaseClient.js';
export const courses = {
  list: (page = 0, search = '') => data(range(list('courses').ilike('name', searchPattern(search)).order('created_at', { ascending: false }).order('id'), page)),
  read: id => data(list('courses').eq('id', id).maybeSingle()),
  create: values => add('courses', values),
  save: (id, values) => update('courses', id, values),
  remove: id => remove('courses', id),
};
