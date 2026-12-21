import { createClient } from '@supabase/supabase-js';

const path = import.meta.env.VITE_SUPABASE_URL;
export const key = import.meta.env.VITE_SUPABASE_ANON_KEY;
export const url = path ? new URL(path, window.location.origin).href.replace(/\/$/, '') : '';
export const supabase = url && key ? createClient(url, key, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
}) : null;

export async function data(request) {
  const { data: result, error } = await request;
  if (error) throw error;
  return result;
}
export function list(table, columns = '*') {
  return supabase.from(table).select(columns);
}
export function add(table, value) {
  return data(supabase.from(table).insert(value).select().single());
}
export function update(table, id, patch) {
  return data(supabase.from(table).update(patch).eq('id', id).select().single());
}
export function remove(table, id) {
  return data(supabase.from(table).delete().eq('id', id).select('id').single());
}
export const rpc = (name, args = {}) => data(supabase.rpc(name, args));
export const pageSize = 24;
export const range = (query, page = 0) => query.range(page * pageSize, (page + 1) * pageSize - 1);
export const searchPattern = (text) => '%' + text.replace(/[\\%_]/g, '\\$&') + '%';
