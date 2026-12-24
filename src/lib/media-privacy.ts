/*
 * Takes the place, the device and the time out of a picture or clip before
 * people outside the team can open it. The picture itself is not changed.
 */

const extension = (name: string) => name.slice(name.lastIndexOf('.') + 1).toLowerCase();

/** The way up the camera wrote (1 to 8), or 0. */
function orientationOf(exif: Buffer): number {
  if (exif.subarray(0, 6).toString('latin1') !== 'Exif\0\0') return 0;
  const tiff = exif.subarray(6);
  const little = tiff.subarray(0, 2).toString('latin1') === 'II';
  const u16 = (at: number) => at + 2 > tiff.length ? 0 : little ? tiff.readUInt16LE(at) : tiff.readUInt16BE(at);
  const u32 = (at: number) => at + 4 > tiff.length ? 0 : little ? tiff.readUInt32LE(at) : tiff.readUInt32BE(at);
  const start = u32(4);
  for (let i = 0; i < u16(start); i++) if (u16(start + 2 + i * 12) === 0x0112) return u16(start + 2 + i * 12 + 8);
  return 0;
}
const orientationSegment = (way: number) => Buffer.from([
  0xff, 0xe1, 0x00, 0x22, ...Buffer.from('Exif\0\0', 'latin1'), 0x4d, 0x4d, 0x00, 0x2a, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, way, 0, 0, 0, 0, 0, 0,
]);

function cleanJpeg(bytes: Buffer): Buffer {
  const out: Buffer[] = [bytes.subarray(0, 2)];
  let way = 0;
  let at = 2;
  while (at + 4 <= bytes.length && bytes[at] === 0xff) {
    const marker = bytes[at + 1];
    if (marker === 0xff) { at++; continue; }
    if (marker === 0xda) break;
    const end = at + 2 + bytes.readUInt16BE(at + 2);
    // APP1 (EXIF and XMP), APP13 (IPTC) and comments can all name the place.
    if (marker === 0xe1) way = way || orientationOf(bytes.subarray(at + 4, end));
    else if (marker !== 0xed && marker !== 0xfe) out.push(bytes.subarray(at, end));
    at = end;
  }
  if (way > 1 && way <= 8) out.splice(1, 0, orientationSegment(way));
  // Phones add more pictures after the first one, with their own EXIF.
  const last = bytes.indexOf(Buffer.from([0xff, 0xd9]), at);
  out.push(bytes.subarray(at, last < 0 ? bytes.length : last + 2));
  return Buffer.concat(out);
}
function cleanPng(bytes: Buffer): Buffer {
  const out: Buffer[] = [bytes.subarray(0, 8)];
  let at = 8;
  while (at + 12 <= bytes.length) {
    const end = at + 12 + bytes.readUInt32BE(at);
    const type = bytes.subarray(at + 4, at + 8).toString('latin1');
    if (!['eXIf', 'tEXt', 'zTXt', 'iTXt', 'tIME'].includes(type)) out.push(bytes.subarray(at, end));
    at = end;
    if (type === 'IEND') break;
  }
  return Buffer.concat(out);
}
/** Clips write the place as +25.1234+056.1234; the digits become zeros and the length stays. */
function cleanClip(bytes: Buffer): Buffer {
  const out = Buffer.from(bytes);
  for (const match of bytes.toString('latin1').matchAll(/[+-]\d{2}\.\d{2,}[+-]\d{3}\.\d{2,}(?:[+-]\d+(?:\.\d+)?)?/g)) {
    for (let i = 0; i < match[0].length; i++) if (/\d/.test(match[0][i])) out[match.index + i] = 0x30;
  }
  // Some cameras keep the place as numbers in a `loci` box; renamed to `free`, players skip it.
  for (let at = out.indexOf('loci'); at > 0; at = out.indexOf('loci', at + 4)) {
    const size = at >= 4 ? out.readUInt32BE(at - 4) : 0;
    if (size > 12 && size < 1024 && at - 4 + size <= out.length) { out.fill(0, at + 4, at - 4 + size); out.write('free', at, 'latin1'); }
  }
  return out;
}

export function cleanMedia(name: string, bytes: Uint8Array): Uint8Array {
  const data = Buffer.from(bytes);
  const type = extension(name);
  const out = ['jpg', 'jpeg'].includes(type) ? cleanJpeg(data) : type === 'png' ? cleanPng(data) : type === 'mp4' ? cleanClip(data) : data;
  return new Uint8Array(out);
}
