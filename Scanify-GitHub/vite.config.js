import { defineConfig, loadEnv } from 'vite';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const proxy = {};
  if (env.VITE_SUPABASE_URL === '/supabase') {
    proxy['/supabase'] = {
      target: env.SCANIFY_API_URL || 'http://127.0.0.1:54321',
      ws: true,
      changeOrigin: true,
      rewrite: (path) => path.replace(/^\/supabase/, ''),
    };
  }
  const mail = {
    name: 'scanify-local-mail',
    configureServer(server) { register(server.middlewares); },
    configurePreviewServer(server) { register(server.middlewares); },
  };
  function register(middleware) {
    if (env.SCANIFY_TEST_MAIL !== 'true') return;
    middleware.use('/kotak-uji-api', async (req, res) => {
      if (req.method !== 'GET') { res.writeHead(405).end(); return; }
      const reply = (code, body) => res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }).end(JSON.stringify(body));
      try {
        const mailpit = env.SCANIFY_MAIL_URL || 'http://127.0.0.1:54324';
        const response = await fetch(mailpit + '/api/v1/messages?limit=25', { signal: AbortSignal.timeout(4000) });
        if (!response.ok) throw Error();
        const { messages = [] } = await response.json();
        const result = await Promise.all(messages.map(async (message) => {
          const full = await fetch(mailpit + '/api/v1/message/' + encodeURIComponent(message.ID), { signal: AbortSignal.timeout(4000) }).then(r => r.json());
          const link = (full.HTML || '').replaceAll('&amp;', '&').match(/token_hash=([a-zA-Z0-9_-]+)&type=(email|recovery)/);
          if (!link) return null;
          return { to: message.To?.[0]?.Address, subject: message.Subject, created: message.Created, token: link[1], type: link[2] };
        }));
        reply(200, result.filter(Boolean));
      } catch { reply(503, { error: 'Kotak masuk pengujian belum tersedia.' }); }
    });
  }
  const allowedHosts = env.CODEX_PREVIEW_HOST ? [env.CODEX_PREVIEW_HOST] : [];
  return { plugins: [mail], server: { proxy, allowedHosts }, preview: { proxy, allowedHosts } };
});
