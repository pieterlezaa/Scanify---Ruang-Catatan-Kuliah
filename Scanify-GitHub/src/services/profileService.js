import { data, list, update, rpc } from './supabaseClient.js';
import { withUploads, signed } from './storageService.js';
export const profile = {
  read: id => data(list('profiles').eq('id', id).single()),
  save: (id, patch) => update('profiles', id, patch),
  avatar: file => withUploads([['avatars', file]], ([path]) => rpc('set_avatar', { p_path: path })),
  avatarUrl: path => signed('avatars', path),
};
