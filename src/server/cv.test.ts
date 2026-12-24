import { strToU8, zipSync } from "fflate";
import sharp from "sharp";
import { expect, it } from "vitest";
import { readCv } from "./cv";

const work = "Backend Engineer, 2021 to 2024. Built the dispatch system in Go.";
/** The smallest PDF that holds one line of text. */
const pdf = (text: string) => {
  const stream = `BT /F1 12 Tf 20 100 Td (${text}) Tj ET`;
  return strToU8(`%PDF-1.4
1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj
2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj
3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 600 200]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>endobj
4 0 obj<</Length ${stream.length}>>stream
${stream}
endstream endobj
5 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj
trailer<</Root 1 0 R>>`);
};

it("reads PDFs and removes contact details", async () => {
  expect(await readCv(pdf(`${work} 0300-1234567`))).toEqual({ kind: "text", text: `${work} [removed]` });
});

it("redraws photos as smaller pictures without hidden data", async () => {
  const photo = await sharp({ create: { width: 3000, height: 1000, channels: 3, background: "white" } }).withExif({ IFD0: { Copyright: "secret place" } }).png().toBuffer();
  const read = await readCv(photo);
  if (read.kind !== "image") throw new Error("not an image");
  const { width, format, exif } = await sharp(read.jpeg).metadata();
  expect({ width, format, exif }).toEqual({ width: 2000, format: "jpeg", exif: undefined });
});

it("refuses files that are empty, damaged, disguised or unreasonably large inside", async () => {
  const huge = zipSync({ "word/document.xml": new Uint8Array(11_000_000).fill(65) });
  const files = [new Uint8Array(), strToU8("MZ program"), strToU8("%PDF-1.4 broken"), pdf("hi"), huge, zipSync({ "evil.exe": strToU8("x") }), new Uint8Array([0xff, 0xd8, 0xff, 0])];
  for (const file of files) expect(await readCv(file)).toEqual({ kind: "unreadable" });
});
