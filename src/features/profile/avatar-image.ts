import 'server-only';
import sharp from 'sharp';

export const AVATAR_MAX_BYTES = 3 * 1024 * 1024;

// Decode only supported raster formats, enforce a pixel cap, and discard EXIF/other metadata.
export async function normalizeAvatar(raw: Buffer): Promise<string | null> {
  if (raw.length === 0 || raw.length > AVATAR_MAX_BYTES) return null;
  try {
    const image = sharp(raw, { limitInputPixels: 16_000_000, animated: false, failOn: 'error' });
    const meta = await image.metadata();
    if (!meta.format || !['jpeg', 'png', 'webp'].includes(meta.format) || (meta.pages ?? 1) !== 1) return null;
    const data = await image.rotate().resize(320, 320, { fit: 'cover' }).webp({ quality: 80 }).toBuffer();
    const photo = data.toString('base64');
    return photo.length >= 16 && photo.length <= 180_000 ? photo : null;
  } catch {
    return null;
  }
}
