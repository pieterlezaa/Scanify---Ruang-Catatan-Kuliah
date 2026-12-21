import { data, list, range, rpc } from './supabaseClient.js';
export const invitations = {
  list: (id, page = 0) => data(range(list('classroom_invites', 'id,created_at,expires_at,max_uses,usage_count,is_active').eq('classroom_id', id).order('created_at', { ascending: false }).order('id'), page)),
  async create(id, hours, maxUses) {
    const [invite] = await rpc('make_invite', { p_room: id, p_hours: hours, p_max_uses: maxUses });
    return invite;
  },
  revoke: id => rpc('revoke_invite', { p_id: id }),
  async redeem(code) {
    const result = await rpc('redeem_invite', { p_code: code.trim() });
    if (result.error) throw Error(result.error);
    return result.classroom_id;
  },
};
