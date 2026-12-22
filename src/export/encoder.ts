export type Format = 'jpeg' | 'webp';

export interface EncodeRequest {
  pixels: ArrayBuffer;
  width: number;
  height: number;
  format: Format;
  quality: number;
}
export interface EncodeReply {
  bytes?: ArrayBuffer;
  error?: string;
}

let worker: Worker | null = null;

/** Encodes in a worker, so the page stays responsive. Call it again only after the previous call has finished. */
export function encode(image: ImageData, format: Format, quality: number): Promise<Blob> {
  worker ??= new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  const current = worker;
  return new Promise((resolve, reject) => {
    const failed = () => {
      // A failed encoder can keep a lot of memory, so the next call starts a new worker.
      current.terminate();
      worker = null;
      reject(new Error('The file could not be made. Choose a smaller size and try again.'));
    };
    current.onmessage = ({ data }: MessageEvent<EncodeReply>) =>
      data.bytes ? resolve(new Blob([data.bytes], { type: `image/${format}` })) : failed();
    current.onerror = failed;
    const pixels = image.data.buffer as ArrayBuffer;
    const request: EncodeRequest = { pixels, width: image.width, height: image.height, format, quality };
    current.postMessage(request, [pixels]);
  });
}
