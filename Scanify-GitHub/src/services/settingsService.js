import { data, list, supabase } from './supabaseClient.js';
export const settings = {
  read: id => data(list('user_settings').eq('user_id', id).single()),
  save: (id, values) => data(supabase.from('user_settings').update(values).eq('user_id', id).select().single()),
};
