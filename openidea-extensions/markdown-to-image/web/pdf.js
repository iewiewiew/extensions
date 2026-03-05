"use strict";

// A4 页面的尺寸与边距，单位为点。
const PDF_PAGE_WIDTH = 595.28;
const PDF_PAGE_HEIGHT = 841.89;
const PDF_MARGIN = 24;

// 每页直接嵌入已经编码的 JPEG，避免再次解码和压缩。
function buildPdf(pages) {
  const encoder = new TextEncoder();
  const chunks = [];
  const offsets = [0];
  let length = 0;
  // 写入文件片段并累计字节长度。
  function append(value) {
    const bytes = typeof value === "string" ? encoder.encode(value) : value;
    chunks.push(bytes);
    length += bytes.byteLength;
  }
  // 写入 PDF 对象并记录偏移。
  function object(body, stream) {
    const id = offsets.length;
    offsets.push(length);
    append(id + " 0 obj\n" + body);
    if (stream) {
      append("\nstream\n");
      append(stream);
      append("\nendstream");
    }
    append("\nendobj\n");
    return id;
  }

  append("%PDF-1.4\n");
  const root = object("<< /Type /Catalog /Pages 2 0 R >>");
  // 前两个对象是目录和页树。之后每页依次写入图片、绘制指令和页面对象。
  const pageIds = pages.map((_, index) => (5 + index * 3) + " 0 R");
  object("<< /Type /Pages /Count " + pages.length + " /Kids [" + pageIds.join(" ") + "] >>");
  for (const { bytes, width, height } of pages) {
    const image = object(
      `<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${bytes.length} >>`,
      bytes,
    );
    const drawWidth = Math.min(PDF_PAGE_WIDTH - 2 * PDF_MARGIN, (PDF_PAGE_HEIGHT - 2 * PDF_MARGIN) * width / height);
    const drawHeight = drawWidth * height / width;
    const x = (PDF_PAGE_WIDTH - drawWidth) / 2;
    const y = PDF_PAGE_HEIGHT - PDF_MARGIN - drawHeight;
    const draw = encoder.encode(`q\n${drawWidth.toFixed(3)} 0 0 ${drawHeight.toFixed(3)} ${x.toFixed(3)} ${y.toFixed(3)} cm\n/Photo Do\nQ\n`);
    const content = object(`<< /Length ${draw.length} >>`, draw);
    object(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PDF_PAGE_WIDTH} ${PDF_PAGE_HEIGHT}] /Resources << /XObject << /Photo ${image} 0 R >> >> /Contents ${content} 0 R >>`);
  }
  // 交叉引用表记录每个对象距文件开头的字节偏移，包括 JPEG 的二进制数据。
  const xref = length;
  append(`xref\n0 ${offsets.length}\n0000000000 65535 f \n`);
  for (const offset of offsets.slice(1)) append(String(offset).padStart(10, "0") + " 00000 n \n");
  append(`trailer\n<< /Size ${offsets.length} /Root ${root} 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(chunks, { type: "application/pdf" });
}
