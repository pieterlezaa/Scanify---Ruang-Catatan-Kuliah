import { data, list, range, update, supabase } from './supabaseClient.js';
export const notifications = {
  list: (page = 0) => data(range(list('notifications').order('created_at', { ascending: false }).order('id'), page)),
  async count() {
    const { count, error } = await supabase.from('notifications').select('id', { count: 'exact', head: true }).eq('is_read', false);
    if (error) throw error;
    return count;
  },
  mark: id => update('notifications', id, { is_read: true }),
};
