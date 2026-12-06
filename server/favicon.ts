export const SJ_LOGO_SOURCE_URL = 'https://i.ibb.co/9k6JdTSB/Vibrant-Gradient-SJ-Logo.png';

const CACHE_TTL_MS = 6 * 60 * 60 * 1000;

let cachedPng: Buffer | null = null;
let cachedAt = 0;
let pendingFetch: Promise<Buffer> | null = null;

async function fetchSourcePng(): Promise<Buffer> {
  const now = Date.now();
  if (cachedPng && now - cachedAt < CACHE_TTL_MS) {
    return cachedPng;
  }

  if (pendingFetch) {
    return pendingFetch;
  }

  pendingFetch = (async () => {
    try {
      const response = await fetch(SJ_LOGO_SOURCE_URL, {
        headers: {
          Accept: 'image/png,image/*;q=0.8,*/*;q=0.5',
        },
      });
      if (!response.ok) {
        throw new Error(`Upstream SJ logo returned HTTP ${response.status}`);
      }
      const arrayBuf = await response.arrayBuffer();
      const buffer = Buffer.from(arrayBuf);
      if (buffer.length === 0) {
        throw new Error('Upstream SJ logo returned an empty payload');
      }
      cachedPng = buffer;
      cachedAt = Date.now();
      return buffer;
    } catch (err) {
      if (cachedPng) {
        return cachedPng;
      }
      throw err;
    } finally {
      pendingFetch = null;
    }
  })();

  return pendingFetch;
}

function wrapPngAsIco(pngBuffer: Buffer): Buffer {
  // Standard PNG-encoded ICO container (6-byte header + 16-byte directory entry + raw PNG payload)
  const header = Buffer.alloc(22);
  header.writeUInt16LE(0, 0); // Reserved
  header.writeUInt16LE(1, 2); // Icon type (1 = ICO)
  header.writeUInt16LE(1, 4); // Number of images
  header.writeUInt8(0, 6); // Width (0 = 256px+ PNG)
  header.writeUInt8(0, 7); // Height (0 = 256px+ PNG)
  header.writeUInt8(0, 8); // Color count
  header.writeUInt8(0, 9); // Reserved
  header.writeUInt16LE(1, 10); // Color planes
  header.writeUInt16LE(32, 12); // Bits per pixel
  header.writeUInt32LE(pngBuffer.length, 14); // Image size in bytes
  header.writeUInt32LE(22, 18); // Offset of image data
  return Buffer.concat([header, pngBuffer]);
}

export interface FaviconPayload {
  body: Buffer;
  contentType: string;
}

export async function getSjFaviconPayload(format: 'png' | 'ico' = 'png'): Promise<FaviconPayload> {
  const pngBuffer = await fetchSourcePng();
  if (format === 'ico') {
    return {
      body: wrapPngAsIco(pngBuffer),
      contentType: 'image/x-icon',
    };
  }
  return {
    body: pngBuffer,
    contentType: 'image/png',
  };
}
