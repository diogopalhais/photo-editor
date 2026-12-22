import encodeJpeg from '@jsquash/jpeg/encode';
import encodeWebp from '@jsquash/webp/encode';
import type { EncodeRequest, EncodeReply } from './encoder.ts';

addEventListener('message', async ({ data }: MessageEvent<EncodeRequest>) => {
  let reply: EncodeReply;
  try {
    const image = new ImageData(new Uint8ClampedArray(data.pixels), data.width, data.height);
    const encode = data.format === 'jpeg' ? encodeJpeg : encodeWebp;
    reply = { bytes: await encode(image, { quality: data.quality }) };
  } catch (error) {
    reply = { error: String(error) };
  }
  postMessage(reply, { transfer: reply.bytes ? [reply.bytes] : [] });
});
