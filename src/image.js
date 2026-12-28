import { open } from "node:fs/promises";

const MAX_BYTES = 20 * 1024 * 1024;

function contentType(bytes) {
  if (bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (bytes.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return "image/jpeg";
  return undefined;
}

/** Reads a local JPEG or PNG. Goes by the file's contents, so other files can't be uploaded by renaming them. */
export async function imageSource(path) {
  const file = await open(path, "r");
  try {
    const info = await file.stat();
    if (!info.isFile()) throw new Error("image_path is not a file.");
    if (info.size > MAX_BYTES) throw new Error("The image is larger than this connector's 20 MB limit.");
    const bytes = await file.readFile();
    const type = contentType(bytes);
    if (!type) throw new Error("Only JPEG and PNG images can be uploaded.");
    return { source_type: "image_base64", content_type: type, data: bytes.toString("base64") };
  } finally {
    await file.close();
  }
}
