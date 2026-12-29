import { check, Problem } from "./base";
import { fileLimit, type AssetType } from "../shared/assets";

// Inspect container structure before queuing or scanning. Never trust a filename,
// browser Content-Type or a short magic prefix as the sole type check.
function mp4(data: Buffer) {
  let pos = 0,
    video = false,
    media = false;
  while (pos + 8 <= data.length) {
    let size = data.readUInt32BE(pos),
      head = 8;
    const name = data.toString("latin1", pos + 4, pos + 8);
    if (size === 1) {
      if (pos + 16 > data.length || data.readUInt32BE(pos + 8) !== 0)
        return false;
      size = data.readUInt32BE(pos + 12);
      head = 16;
    } else if (size === 0) size = data.length - pos;
    if (size < head || pos + size > data.length) return false;
    if (
      pos === 0 &&
      (name !== "ftyp" ||
        size < head + 8 ||
        !/^(isom|iso[2-9]|mp4[12]|avc1|M4V |MSNV)$/.test(
          data.toString("latin1", pos + head, pos + head + 4),
        ))
    )
      return false;
    if (name === "moov") {
      const tracks = data.subarray(pos + head, pos + size);
      video =
        tracks.includes("trak") &&
        tracks.includes("hdlr") &&
        tracks.includes("vide");
    }
    if (name === "mdat" && size > head) media = true;
    pos += size;
  }
  return pos === data.length && video && media;
}
export function validate(data: Buffer): AssetType {
  const n = data.length;
  check(n > 0 && n <= fileLimit, "Choose a non-empty file up to 5 MB.", 400);
  const header = data.subarray(0, 128).toString("latin1");
  if (
    /^%PDF-(1\.[0-7]|2\.0)[\r\n]/.test(header) &&
    /%%EOF[\0\s]*$/.test(data.subarray(-1024).toString("latin1")) &&
    data.includes("obj") &&
    data.includes("startxref")
  )
    return "application/pdf";
  if (
    n > 45 &&
    data.subarray(0, 8).toString("hex") === "89504e470d0a1a0a" &&
    data.readUInt32BE(8) === 13 &&
    header.slice(12, 16) === "IHDR" &&
    data.includes("IDAT") &&
    data.subarray(-8).toString("hex") === "49454e44ae426082"
  )
    return "image/png";
  if (
    n > 24 &&
    header.startsWith("\xff\xd8\xff") &&
    data.includes(Buffer.from([255, 218])) &&
    data.readUInt16BE(n - 2) === 0xffd9
  )
    return "image/jpeg";
  if (
    n > 20 &&
    header.startsWith("RIFF") &&
    data.readUInt32LE(4) === n - 8 &&
    /^WEBPVP8[ LX]/.test(header.slice(8))
  )
    return "image/webp";
  if (n > 32 && header.slice(4, 8) === "ftyp" && mp4(data)) return "video/mp4";
  if (
    n > 32 &&
    header.startsWith("\x1a\x45\xdf\xa3") &&
    header.includes("\x42\x82\x84webm") &&
    data.includes(Buffer.from("18538067", "hex")) &&
    data.includes(Buffer.from("1f43b675", "hex"))
  )
    return "video/webm";
  if (
    n > 30 &&
    header.startsWith("OggS\0") &&
    /OpusHead|\x01vorbis|Speex   |\x7fFLAC/.test(header)
  )
    return "audio/ogg";
  throw new Problem(
    "Unsupported or incomplete file. Choose a PDF, JPEG, PNG, WebP, MP4, WebM or OGG.",
    400,
  );
}
