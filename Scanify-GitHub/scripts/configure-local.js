import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { SignJWT } from 'jose';

const file = '.env.stack';
const origin = process.env.SCANIFY_SITE_URL || 'http://localhost:3000';
if (!existsSync(file)) {
  const secret = size => randomBytes(size).toString('hex');
  const key = secret(32);
  const jwt = role => new SignJWT({ role }).setProtectedHeader({ alg:'HS256', typ:'JWT' })
    .setIssuer('supabase').setIssuedAt().setExpirationTime('10y').sign(new TextEncoder().encode(key));
  const [anon,service] = await Promise.all([jwt('anon'),jwt('service_role')]);
  writeFileSync(file, [
    'SCANIFY_SITE_URL=' + origin, 'SCANIFY_DB_PASSWORD=' + secret(24), 'SCANIFY_JWT_SECRET=' + key,
    'SCANIFY_SECRET_BASE=' + secret(44), 'SCANIFY_RELEASE_COOKIE=' + secret(24), 'SCANIFY_REALTIME_ENC=' + secret(8),
    'SCANIFY_ANON_KEY=' + anon, 'SCANIFY_SERVICE_ROLE_KEY=' + service, 'SCANIFY_JOB_TOKEN=' + secret(32),
  ].join('\n')+'\n',{ mode:0o600 });
}
const stack = Object.fromEntries(readFileSync(file,'utf8').trim().split('\n').map(line=>{
  const i=line.indexOf('='); return [line.slice(0,i),line.slice(i+1)];
}));
writeFileSync('.env.local', [
  'VITE_SUPABASE_URL=/supabase','VITE_SUPABASE_ANON_KEY=' + stack.SCANIFY_ANON_KEY,
  'VITE_TEST_MAIL=true','SCANIFY_TEST_MAIL=true','SCANIFY_API_URL=http://127.0.0.1:54321',
  'SCANIFY_MAIL_URL=http://127.0.0.1:54324',
].join('\n')+'\n',{ mode:0o600 });
