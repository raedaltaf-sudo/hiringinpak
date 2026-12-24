import "server-only";
import { unzipSync } from "fflate";
import sharp from "sharp";
import { extractText, getDocumentProxy } from "unpdf";
import { redactCv } from "@/domain/redaction";

export const MAX_CV_BYTES = 5 * 1024 * 1024;
const MAX_TEXT = 20_000;
type Read = { kind: "text"; text: string } | { kind: "image"; jpeg: Buffer } | { kind: "unreadable" };

const starts = (bytes: Uint8Array, ...signature: number[]) => signature.every((byte, i) => bytes[i] === byte);
const isImage = (b: Uint8Array) => starts(b, 0xff, 0xd8, 0xff) || starts(b, 0x89, 0x50, 0x4e, 0x47)
  || (starts(b, 0x52, 0x49, 0x46, 0x46) && Buffer.from(b.subarray(8, 12)).toString() === "WEBP");

const within = <T>(ms: number, work: Promise<T>) =>
  Promise.race([work, new Promise<never>((_, reject) => { setTimeout(() => reject(new Error("too slow")), ms).unref(); })]);

/** Looks at the contents, not the file name. The file stays in memory and is never stored. */
export async function readCv(bytes: Uint8Array): Promise<Read> {
  try {
    if (starts(bytes, 0x25, 0x50, 0x44, 0x46)) {
      const pdf = await within(15_000, getDocumentProxy(bytes));
      if (pdf.numPages > 15) return { kind: "unreadable" };
      return asText((await within(15_000, extractText(pdf, { mergePages: false }))).text.join("\n"));
    }
    if (starts(bytes, 0x50, 0x4b)) return asText(readDocx(bytes));
    if (isImage(bytes)) {
      // Drawing it again drops hidden data such as where the photo was taken.
      const jpeg = await sharp(bytes, { limitInputPixels: 50_000_000 }).rotate().resize(2000, 2000, { fit: "inside", withoutEnlargement: true }).jpeg({ quality: 85 }).toBuffer();
      return { kind: "image", jpeg };
    }
  } catch { /* A damaged or hostile file. */ }
  return { kind: "unreadable" };
}

export function asText(raw: string): Read {
  const text = redactCv(raw.replaceAll("\0", "")).slice(0, MAX_TEXT);
  return (text.match(/\p{L}/gu)?.length ?? 0) < 40 ? { kind: "unreadable" } : { kind: "text", text };
}

function readDocx(bytes: Uint8Array) {
  const name = "word/document.xml";
  const file = unzipSync(bytes, { filter: (entry) => entry.name === name && entry.originalSize < 10_000_000 })[name];
  if (!file) return "";
  return Buffer.from(file).toString("utf8")
    .replace(/<w:(?:tab|br)\b[^>]*>/g, " ").replace(/<\/w:p>/g, "\n").replace(/<[^>]*>/g, "")
    .replace(/&(lt|gt|quot|apos|amp);/g, (_, name: "lt") => ({ lt: "<", gt: ">", quot: '"', apos: "'", amp: "&" })[name]);
}
