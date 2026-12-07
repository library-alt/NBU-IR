// app/lib/oai/xml.ts

/** ตัดอักขระที่ XML 1.0 ไม่อนุญาต (เช่น control characters ที่ติดมาจาก PDF) */
export function stripInvalidXmlChars(value: string): string {
  return value.replace(/[^\x09\x0A\x0D\x20-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, '');
}

export function escapeXml(value: unknown): string {
  return stripInvalidXmlChars(String(value ?? ''))
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * escape เนื้อหาของ element: เหมือน escapeXml และเขียน "E" "F" (พิมพ์ใหญ่) เป็น numeric character reference
 * (&#69; &#70;) ซึ่งเป็น XML มาตรฐาน — ThaiLIS/TDC ตัดตัวอักษรสองตัวนี้ทิ้งจากข้อความ ("English" → "nglish",
 * "Fu" → "u") ตัวอ่าน XML ทุกตัวแปลงกลับเป็นตัวอักษรเดิมให้เอง
 * (ค่า attribute เช่น error code / verb ไม่แปลง เพื่อให้เทียบค่ากันตรง ๆ ได้)
 */
export function escapeXmlText(value: unknown): string {
  return escapeXml(value).replace(/E/g, '&#69;').replace(/F/g, '&#70;');
}

/** สร้าง element: el('dc:title', 'x', { 'xml:lang': 'th' }) → <dc:title xml:lang="th">x</dc:title> */
export function el(name: string, content: string | null | undefined, attrs: Record<string, string | number | undefined> = {}): string {
  const attrText = Object.entries(attrs)
    .filter(([, v]) => v !== undefined && v !== '')
    .map(([k, v]) => ` ${k}="${escapeXml(v)}"`)
    .join('');
  if (content === null || content === undefined || content === '') return `<${name}${attrText}/>`;
  return `<${name}${attrText}>${escapeXmlText(content)}</${name}>`;
}

/** element ที่มีลูกเป็น XML (ไม่ escape เนื้อหา) */
export function wrap(name: string, inner: string, attrs: Record<string, string | number | undefined> = {}): string {
  const attrText = Object.entries(attrs)
    .filter(([, v]) => v !== undefined && v !== '')
    .map(([k, v]) => ` ${k}="${escapeXml(v)}"`)
    .join('');
  return `<${name}${attrText}>${inner}</${name}>`;
}
