export function formatImageDataUrl(extension: string, base64: string): string {
  const normalized = extension.toLowerCase().replace(/^\./, "");
  const mimeTypes: Record<string, string> = {
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    png: "image/png",
    webp: "image/webp",
    gif: "image/gif",
    bmp: "image/bmp",
    svg: "image/svg+xml"
  };
  if (!mimeTypes[normalized]) {
    throw new Error(`Unsupported image format: ${extension}`);
  }
  return `data:${mimeTypes[normalized]};base64,${base64}`;
}
