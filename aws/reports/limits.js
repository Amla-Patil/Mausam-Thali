export const maxBytes = 8 * 1024 * 1024,
  maxPages = 10;
export const mime = {
  pdf: "application/pdf",
  png: "image/png",
  jpg: "image/jpeg",
};
export function identify(bytes, kind) {
  if (
    !Object.hasOwn(mime, kind) ||
    bytes.length < 16 ||
    bytes.length > maxBytes
  )
    throw Error("file");
  const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  if (kind === "pdf") {
    if (
      new TextDecoder().decode(bytes.subarray(0, 5)) !== "%PDF-" ||
      !new TextDecoder().decode(bytes.slice(-1024)).includes("%%EOF")
    )
      throw Error("pdf");
    return;
  }
  let w, h;
  if (kind === "png") {
    if (
      data.getUint32(0) !== 0x89504e47 ||
      data.getUint32(4) !== 0x0d0a1a0a ||
      data.getUint32(12) !== 0x49484452 ||
      data.getUint32(bytes.length - 8) !== 0x49454e44
    )
      throw Error("png");
    w = data.getUint32(16);
    h = data.getUint32(20);
  } else {
    if (
      data.getUint16(0) !== 0xffd8 ||
      data.getUint16(bytes.length - 2) !== 0xffd9
    )
      throw Error("jpeg");
    let p = 2;
    while (p + 9 < bytes.length && bytes[p] === 255) {
      const tag = bytes[p + 1],
        len = data.getUint16(p + 2);
      if (len < 2 || p + len + 2 > bytes.length) break;
      if ([192, 193, 194].includes(tag)) {
        h = data.getUint16(p + 5);
        w = data.getUint16(p + 7);
        break;
      }
      p += 2 + len;
    }
  }
  if (!w || !h || w * h > 20000000 || Math.max(w, h) > 10000)
    throw Error("dimensions");
}
export function pageLimit(n) {
  if (!Number.isInteger(n) || n < 1 || n > maxPages) throw Error("pages");
}
