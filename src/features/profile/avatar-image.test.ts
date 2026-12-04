import sharp from 'sharp';
import { expect, it } from 'vitest';
import { AVATAR_MAX_BYTES, normalizeAvatar } from './avatar-image';

it('writes a 320px WebP and strips input metadata', async () => {
  const jpeg = await sharp({ create: { width: 500, height: 240, channels: 3, background: 'teal' } })
    .jpeg()
    .withMetadata()
    .toBuffer();
  const data = await normalizeAvatar(jpeg);
  expect(data).toBeTruthy();
  const meta = await sharp(Buffer.from(data!, 'base64')).metadata();
  expect(meta).toMatchObject({ format: 'webp', width: 320, height: 320 });
  expect(meta.exif).toBeUndefined();
});

it('does not store invalid or unsupported raster inputs and enforces limits', async () => {
  expect(await normalizeAvatar(Buffer.from('not a picture'))).toBeNull();
  expect(
    await normalizeAvatar(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>')),
  ).toBeNull();
  expect(await normalizeAvatar(Buffer.alloc(AVATAR_MAX_BYTES + 1))).toBeNull();
  const large = await sharp({ create: { width: 4100, height: 4100, channels: 3, background: 'teal' } })
    .jpeg()
    .toBuffer();
  expect(await normalizeAvatar(large)).toBeNull();
});
