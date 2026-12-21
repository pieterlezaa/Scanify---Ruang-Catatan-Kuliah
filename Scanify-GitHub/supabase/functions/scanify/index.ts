import { createClient } from "npm:@supabase/supabase-js@2.110.0";
import { imageSize } from "npm:image-size@2.0.2";

const MiB = 1024 * 1024;
const sizeCaps: Record<string, number> = {
  avatars: 3, "original-scans": 15, "processed-scans": 5,
  thumbnails: 1, "pdf-exports": 25, "classroom-covers": 5,
};
const url = Deno.env.get("SUPABASE_URL")!;
const secret = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const options = { auth: { autoRefreshToken: false, persistSession: false } };
const admin = createClient(url, secret, options);
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info, x-scanify-bucket",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Cache-Control": "no-store",
};
class RequestError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}
function reply(data: unknown, status = 200) {
  return Response.json(data, { status, headers: cors });
}
async function read(req: Request, limit: number) {
  if (Number(req.headers.get("content-length")) > limit) throw new RequestError("Berkas melebihi batas unggahan.", 413);
  if (!req.body) throw new RequestError("Isi permintaan kosong.");
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      throw new RequestError("Berkas melebihi batas unggahan.", 413);
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return bytes;
}
function validate(bytes: Uint8Array, bucket: string, claimed: string) {
  const text = new TextDecoder();
  if (bucket === "pdf-exports") {
    if (claimed !== "application/pdf" || !/^%PDF-1\.[0-7]/.test(text.decode(bytes.subarray(0, 8))) ||
      !/%%EOF\s*$/.test(text.decode(bytes.subarray(-256)))) throw new RequestError("Dokumen PDF tidak valid.");
    return { mime: "application/pdf", ext: "pdf" };
  }
  const extension = ({ "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" })[claimed];
  if (!extension || (["processed-scans", "thumbnails"].includes(bucket) && extension !== "jpg"))
    throw new RequestError("Gunakan gambar JPG, PNG, atau WebP sesuai tujuan unggahan.");
  try {
    const info = imageSize(bytes);
    const webpLength = extension === "webp" && bytes.length >= 20
      ? new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(4, true) + 8 : 0;
    const hasEnd = extension === "jpg" ? bytes.at(-2) === 255 && bytes.at(-1) === 217
      : extension === "png" ? bytes.length >= 45 && text.decode(bytes.subarray(-8, -4)) === "IEND"
      : webpLength === bytes.length;
    if (info.type !== extension || !hasEnd || !info.width || !info.height ||
      info.width > 16384 || info.height > 16384 || info.width * info.height > 64_000_000) throw new Error();
    return { mime: claimed, ext: extension };
  } catch {
    throw new RequestError("Isi berkas gambar tidak sesuai format atau dimensinya terlalu besar.");
  }
}
async function remove(rows: { path: string; bucket: string }[]) {
  const removed: string[] = [];
  const buckets = new Set(rows.map((row) => row.bucket));
  for (const bucket of buckets) {
    const paths = rows.filter((row) => row.bucket === bucket).map((row) => row.path);
    const result = await admin.storage.from(bucket).remove(paths);
    if (!result.error) removed.push(...paths);
  }
  if (removed.length) await admin.rpc("storage_removed", { p_paths: removed }).throwOnError();
  return removed.length;
}
Deno.serve({ hostname: Deno.env.get("SCANIFY_EDGE_HOST") || "0.0.0.0", port: Number(Deno.env.get("SCANIFY_EDGE_PORT")) || 8000 }, async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return reply({ error: "Metode tidak didukung." }, 405);
  const operation = new URL(req.url).pathname.split("/").at(-1);
  try {
    const token = req.headers.get("Authorization")?.match(/^Bearer (.+)$/i)?.[1];
    if (!token) throw new RequestError("Silakan masuk.", 401);
    const { data: { user } } = await admin.auth.getUser(token);
    if (!user || !user.email_confirmed_at) throw new RequestError("Sesi berakhir atau email belum dikonfirmasi.", 401);
    if (operation === "upload") {
      const bucket = req.headers.get("x-scanify-bucket") ?? "";
      if (!Object.hasOwn(sizeCaps, bucket)) throw new RequestError("Tujuan unggahan tidak valid.");
      const cap = Number(Deno.env.get("SCANIFY_MAX_UPLOAD_MB")) || 25;
      const bytes = await read(req, Math.min(cap, sizeCaps[bucket]) * MiB);
      const file = validate(bytes, bucket, req.headers.get("content-type") ?? "");
      const path = user.id + "/" + crypto.randomUUID() + "." + file.ext;
      const quota = (Number(Deno.env.get("SCANIFY_QUOTA_MB")) || 250) * MiB;
      const reservation = await admin.rpc("reserve_asset", {
        p_user: user.id, p_path: path, p_bucket: bucket, p_size: bytes.length, p_quota: quota,
      });
      if (reservation.error) throw new RequestError("Kuota penyimpanan akun telah tercapai.", 413);
      const upload = await admin.storage.from(bucket).upload(path, bytes, { contentType: file.mime, cacheControl: "60" });
      if (upload.error) {
        const cleanup = await admin.rpc("storage_discard", { p_user: user.id, p_paths: [path] });
        if (!cleanup.error) await remove(cleanup.data);
        throw new RequestError("Gagal menyimpan berkas. Coba lagi.", 503);
      }
      return reply({ path });
    }
    const input = JSON.parse(new TextDecoder().decode(await read(req, 16384)));
    if (operation === "discard") {
      const paths = Array.isArray(input.paths) ? input.paths : [];
      if (paths.length > 20 || !paths.every((path) => typeof path === "string" && path.startsWith(user.id + "/")))
        throw new RequestError("Daftar berkas tidak valid.");
      const { data } = await admin.rpc("storage_discard", { p_user: user.id, p_paths: paths }).throwOnError();
      return reply({ removed: await remove(data) });
    }
    return reply({ error: "Operasi tidak ditemukan." }, 404);
  } catch (error) {
    if (error instanceof RequestError) return reply({ error: error.message }, error.status);
    if (error instanceof SyntaxError) return reply({ error: "Format permintaan tidak valid." }, 400);
    console.error(error);
    return reply({ error: "Layanan sedang bermasalah. Coba lagi." }, 500);
  }
});
