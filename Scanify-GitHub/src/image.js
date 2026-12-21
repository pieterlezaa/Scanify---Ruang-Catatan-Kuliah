export const imageTypes = ['image/jpeg', 'image/png', 'image/webp'];
export const acceptedImages = imageTypes.join(',');
const maxScan = Number(import.meta.env.VITE_UPLOAD_MAX_MB || 15) * 1048576;

export function canvas(width, height) {
  return Object.assign(document.createElement('canvas'), { width, height });
}
export function encode(surface, quality) {
  return new Promise((resolve, reject) => surface.toBlob(blob => {
    if (blob) resolve(blob);
    else reject(Error('Gambar tidak dapat disimpan.'));
  }, 'image/jpeg', quality / 100));
}
export function scaled(source, max) {
  const ratio = Math.min(1, max / Math.max(source.width, source.height));
  const out = canvas(Math.max(1, Math.round(source.width * ratio)), Math.max(1, Math.round(source.height * ratio)));
  const ctx = out.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, out.width, out.height);
  ctx.drawImage(source, 0, 0, out.width, out.height);
  return out;
}
export async function bitmap(file) {
  if (!imageTypes.includes(file.type)) throw Error('Pilih gambar JPG, PNG, atau WebP.');
  if (file.size > maxScan || !file.size) throw Error('Ukuran gambar melebihi batas unggahan.');
  let source;
  try { source = await createImageBitmap(file); } catch { throw Error('Isi berkas gambar tidak dapat dibaca.'); }
  if (source.width * source.height > 64_000_000 || Math.max(source.width, source.height) > 16384) {
    source.close();
    throw Error('Dimensi gambar terlalu besar.');
  }
  return source;
}
export async function imageOutput(surface, quality, original = null) {
  const [processed, thumb] = await Promise.all([encode(surface, quality), encode(scaled(surface, 320), 75)]);
  return { processed, thumb, original, width: surface.width, height: surface.height };
}
export async function prepareImage(file, quality, keepOriginal = true) {
  const source = await bitmap(file);
  try {
    return await imageOutput(scaled(source, 1800), quality, keepOriginal ? file : null);
  } finally { source.close(); }
}

export function paint(surface, source, settings) {
  const { rotation, filter, contrast, brightness, crop } = settings;
  const swap = rotation % 180 !== 0;
  const width = swap ? source.height : source.width;
  const height = swap ? source.width : source.height;
  surface.width = width;
  surface.height = height;
  const ctx = surface.getContext('2d', { willReadFrequently: true });
  ctx.save();
  ctx.translate(width / 2, height / 2);
  ctx.rotate(rotation * Math.PI / 180);
  ctx.filter = `brightness(${100 + brightness}%) contrast(${100 + contrast}%)${filter === 'original' ? '' : ' grayscale(100%)'}`;
  ctx.drawImage(source, -source.width / 2, -source.height / 2);
  ctx.restore();
  if (filter === 'bw') adaptiveThreshold(ctx, width, height);
  if (crop) {
    const out = canvas(crop.w, crop.h);
    out.getContext('2d').drawImage(surface, crop.x, crop.y, crop.w, crop.h, 0, 0, crop.w, crop.h);
    surface.width = out.width;
    surface.height = out.height;
    surface.getContext('2d').drawImage(out, 0, 0);
  }
}
function adaptiveThreshold(ctx, width, height) {
  const pixels = ctx.getImageData(0, 0, width, height);
  const stride = width + 1;
  const integral = new Uint32Array(stride * (height + 1));
  for (let y = 1; y <= height; y++) {
    let sum = 0;
    for (let x = 1; x <= width; x++) {
      sum += pixels.data[4 * ((y - 1) * width + x - 1)];
      integral[y * stride + x] = integral[(y - 1) * stride + x] + sum;
    }
  }
  const radius = Math.max(10, Math.round(Math.min(width, height) / 40));
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const l = Math.max(0, x - radius), r = Math.min(width, x + radius + 1);
      const t = Math.max(0, y - radius), b = Math.min(height, y + radius + 1);
      const sum = integral[b * stride + r] - integral[t * stride + r] - integral[b * stride + l] + integral[t * stride + l];
      const i = 4 * (y * width + x);
      const level = pixels.data[i] >= sum / ((r - l) * (b - t)) - 12 ? 255 : 0;
      pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = level;
    }
  }
  ctx.putImageData(pixels, 0, 0);
}
