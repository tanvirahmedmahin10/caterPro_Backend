import env from '../../config/env.js';
import AppError from '../../errors/AppError.js';

export const maxProfileImageSize = 5 * 1024 * 1024;

export async function uploadProfileImage(image: Buffer, contentType: string): Promise<string> {
  const isJpeg = image.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]));
  const isPng = image.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  if ((contentType !== 'image/jpeg' || !isJpeg) && (contentType !== 'image/png' || !isPng)) {
    throw new AppError(400, 'Choose a JPEG or PNG photo.');
  }
  if (!env.IMGBB_API_KEY) {
    throw new AppError(503, 'Profile photo uploads are not configured.');
  }

  const form = new FormData();
  form.set('image', image.toString('base64'));
  const endpoint = new URL('https://api.imgbb.com/1/upload');
  endpoint.searchParams.set('key', env.IMGBB_API_KEY);

  try {
    const response = await fetch(endpoint, {
      method: 'POST', body: form, redirect: 'error', signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) throw new Error('Upload rejected');
    const result = await response.json() as { data?: { url?: string } };
    const url = result.data?.url && URL.parse(result.data.url);
    if (!url || url.protocol !== 'https:' || url.hostname !== 'i.ibb.co' || url.username || url.password) {
      throw new Error('Invalid image URL');
    }
    return url.href;
  } catch {
    throw new AppError(502, 'Could not upload your photo. Please try again.');
  }
}
