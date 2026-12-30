export const fileLimit = 5 * 1024 * 1024;
// Encoded characters, divisible by four. Even percent-escaped form fields fit under 1 MiB.
export const uploadPartLength = 256 * 1024;
export const caseLimit = 25 * 1024 * 1024;
export const caseCount = 10;
export const assetTypes = {
  "application/pdf": ["PDF", "pdf", "Documents"],
  "image/jpeg": ["JPEG", "jpg", "Images"],
  "image/png": ["PNG", "png", "Images"],
  "image/webp": ["WebP", "webp", "Images"],
  "video/mp4": ["MP4", "mp4", "Videos"],
  "video/webm": ["WebM", "webm", "Videos"],
  "audio/ogg": ["OGG", "ogg", "Audio"],
} as const;
export type AssetType = keyof typeof assetTypes;
export const assetAccept = Object.values(assetTypes)
  .map(([, ext]) => "." + ext)
  .concat(".jpeg")
  .join(",");
export type Asset = {
  id: string;
  size: number;
  mime: AssetType;
  created: string;
  source: "reporter" | "staff" | "legacy";
  scanState: "pending" | "clean" | "blocked";
  checksum?: string;
};
export function displayBytes(size: number) {
  return size < 1024
    ? size + " B"
    : size < 1048576
      ? Math.ceil(size / 1024) + " KB"
      : (size / 1048576).toFixed(1) + " MB";
}
