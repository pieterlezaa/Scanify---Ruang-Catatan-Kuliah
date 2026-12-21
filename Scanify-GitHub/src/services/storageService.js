import { data, key, supabase, url } from './supabaseClient.js';
const cache = new Map();
export function clearFileCache() { cache.clear(); }
async function bearer() {
  const { session } = await data(supabase.auth.getSession());
  if (!session) throw Error('Silakan masuk kembali.');
  return session.access_token;
}
export async function edge(operation, value) {
  const response = await fetch(url + '/functions/v1/scanify/' + operation, {
    method: 'POST', headers: { apikey: key, Authorization: 'Bearer ' + await bearer(), 'Content-Type': 'application/json' },
    body: JSON.stringify(value),
  });
  const json = await response.json().catch(() => ({}));
  if (!response.ok) throw Error(json.error ?? 'Layanan berkas belum tersedia. Coba lagi.');
  return json;
}
export async function upload(bucket, file, progress = () => {}) {
  const token = await bearer();
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', url + '/functions/v1/scanify/upload');
    xhr.timeout = 120000;
    xhr.setRequestHeader('apikey', key);
    xhr.setRequestHeader('Authorization', 'Bearer ' + token);
    xhr.setRequestHeader('Content-Type', file.type);
    xhr.setRequestHeader('x-scanify-bucket', bucket);
    xhr.upload.onprogress = e => { if (e.lengthComputable) progress(e.loaded / e.total); };
    const fail = () => reject(Error('Koneksi unggahan terputus. Coba lagi.'));
    xhr.onerror = xhr.ontimeout = xhr.onabort = fail;
    xhr.onload = () => {
      let response;
      try { response = JSON.parse(xhr.responseText); } catch { response = {}; }
      if (xhr.status >= 200 && xhr.status < 300 && response.path) resolve(response.path);
      else reject(Error(response.error ?? 'Gagal mengunggah berkas.'));
    };
    xhr.send(file);
  });
}
export async function withUploads(files, save, progress = () => {}) {
  const paths = [];
  let complete = false;
  try {
    for (const [bucket, file] of files) {
      paths.push(await upload(bucket, file, fraction => progress((paths.length + fraction) / files.length)));
    }
    const result = await save(paths);
    complete = true;
    progress(1);
    return result;
  } finally {
    // Only unattached assets are eligible, including after an ambiguous response.
    if (!complete && paths.length) await edge('discard', { paths }).catch(() => {});
  }
}
export async function signed(bucket, path) {
  if (!path) return '';
  const id = bucket + '/' + path;
  const saved = cache.get(id);
  if (saved?.expires > Date.now()) return saved.url;
  const { signedUrl } = await data(supabase.storage.from(bucket).createSignedUrl(path, 120));
  if (cache.size > 250) cache.clear();
  cache.set(id, { url: signedUrl, expires: Date.now() + 90000 });
  return signedUrl;
}
export async function readFile(bucket, path) {
  const response = await fetch(await signed(bucket, path));
  if (!response.ok) throw Error('Berkas tidak dapat dibuka.');
  return response.blob();
}
export function download(blob, name) {
  const objectUrl = URL.createObjectURL(blob);
  const link = Object.assign(document.createElement('a'), { href: objectUrl, download: name });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(objectUrl), 5000);
}
