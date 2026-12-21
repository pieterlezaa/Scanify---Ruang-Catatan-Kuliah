import { data, list, range, rpc, searchPattern, update } from './supabaseClient.js';
import { withUploads } from './storageService.js';
export const classrooms = {
  list: (page = 0, search = '') => data(range(list('classrooms').ilike('name', searchPattern(search)).order('created_at', { ascending: false }).order('id'), page)),
  ids: userId => data(list('classroom_members', 'classroom_id,user_id').eq('user_id', userId)),
  read: id => data(list('classrooms').eq('id', id).maybeSingle()),
  create: values => rpc('create_classroom', { p_name: values.name, p_course_code: values.course_code, p_lecturer: values.lecturer, p_description: values.description }),
  save: (id, values) => update('classrooms', id, values),
  members: (id, page = 0) => data(range(list('classroom_members', '*,profiles(full_name,username,avatar_path)').eq('classroom_id', id).order('joined_at').order('id'), page)),
  role: (id, userId) => data(list('classroom_members', 'role').eq('classroom_id', id).eq('user_id', userId).maybeSingle()),
  setRole: (id, user, role) => rpc('set_member_role', { p_room: id, p_person: user, p_role: role }),
  transfer: (id, user) => rpc('transfer_classroom', { p_room: id, p_person: user }),
  leave: id => rpc('leave_classroom', { p_room: id }),
  remove: id => rpc('delete_classroom', { p_room: id }),
  activity: (id, page = 0) => data(range(list('activity_logs', '*,profiles(full_name)').eq('classroom_id', id).order('created_at', { ascending: false }).order('id'), page)),
  cover: (id, file) => withUploads([['classroom-covers', file]], ([path]) => rpc('set_cover', { p_room: id, p_path: path })),
};
