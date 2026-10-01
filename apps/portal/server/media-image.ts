import sharp from "sharp";
import { createHash } from "node:crypto";
import { ApiError } from "./core";

function byteFormat(bytes: Buffer) {
  if (bytes.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]))) return "png";
  if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return "jpeg";
  if (["GIF87a", "GIF89a"].includes(bytes.subarray(0, 6).toString("ascii"))) return "gif";
  if (bytes.subarray(0, 4).toString("ascii") === "RIFF" && bytes.subarray(8, 12).toString("ascii") === "WEBP") return "webp";
  return null;
}
function completeGif(bytes: Buffer) {
  // GIF decoders tolerate missing trailing blocks. Validate the complete
  // container before decoding so an intact first frame cannot hide truncation.
  if (bytes.length < 13) return false;
  let offset = 13 + ((bytes[10]! & 0x80) ? 3 * (1 << ((bytes[10]! & 7) + 1)) : 0);
  let frames = 0;
  function subBlocks() {
    while (offset < bytes.length) {
      const size = bytes[offset++]!;
      if (size === 0) return true;
      offset += size;
      if (offset > bytes.length) return false;
    }
    return false;
  }
  while (offset < bytes.length) {
    const block = bytes[offset++]!;
    if (block === 0x3b) return frames > 0;
    if (block === 0x21) { offset++; if (!subBlocks()) return false; }
    else if (block === 0x2c) {
      if (offset + 9 > bytes.length) return false;
      const packed = bytes[offset + 8]!;
      offset += 9 + ((packed & 0x80) ? 3 * (1 << ((packed & 7) + 1)) : 0);
      if (offset >= bytes.length) return false;
      offset++; // LZW minimum code size; pixel validity is checked by Sharp.
      if (!subBlocks()) return false;
      frames++;
    } else return false;
  }
  return false;
}
export async function decodeMediaImage(bytes: Buffer, mimeType: string, filename: string) {
  const format = byteFormat(bytes);
  if (!format || `image/${format}` !== mimeType) throw new ApiError(422, "The image bytes do not match an allowed image type.");
  if ((format === "gif" && !completeGif(bytes)) || (format === "webp" && bytes.readUInt32LE(4) + 8 > bytes.length)) throw new ApiError(422, "This image is invalid or incomplete.");
  try {
    const decoder = sharp(bytes, { animated: true, failOn: "warning" });
    const metadata = await decoder.metadata();
    if (metadata.format !== format || !metadata.width || !metadata.height) throw new Error("Invalid image.");
    // Stats forces every frame to decode, including trailing GIF/WebP frames,
    // without allocating a full uncompressed image in JavaScript. Keep decoder safety defaults.
    await decoder.stats();
    const frameHeight = metadata.pageHeight || metadata.height;
    const oriented = [5, 6, 7, 8].includes(metadata.orientation || 1);
    const thumbnail = await sharp(bytes, { page: 0, pages: 1, failOn: "warning" }).rotate()
      .resize({ width: 480, height: 360, fit: "inside", withoutEnlargement: true }).webp({ quality: 80 }).toBuffer();
    return { bytes, thumbnail, filename, mimeType: mimeType!, width: oriented ? frameHeight : metadata.width, height: oriented ? metadata.width : frameHeight,
      sha256: createHash("sha256").update(bytes).digest("hex") };
  } catch { throw new ApiError(422, "This image is invalid or incomplete. Choose a valid PNG, JPEG, WebP, or GIF."); }
}
