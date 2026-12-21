import { supabase } from './supabaseClient.js';

const channels = new Map();
export async function watch(userId, roomIds, onChange, onStatus) {
  const desired = new Set(['scanify:user:' + userId, ...roomIds.map(id => 'scanify:class:' + id)]);
  await Promise.all([...channels].filter(([topic]) => !desired.has(topic)).map(async ([topic, channel]) => {
    channels.delete(topic);
    await supabase.removeChannel(channel);
  }));
  for (const topic of desired) {
    if (channels.has(topic)) continue;
    const channel = supabase.channel(topic, { config: { private: true } });
    channels.set(topic, channel);
    channel.on('broadcast', { event: 'ubah' }, onChange).subscribe(status => {
      if (topic.startsWith('scanify:user:')) onStatus?.(status);
    });
  }
}
export async function unwatch() {
  const active = [...channels.values()];
  channels.clear();
  await Promise.all(active.map(channel => supabase.removeChannel(channel)));
}
