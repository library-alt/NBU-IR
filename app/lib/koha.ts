// app/lib/koha.ts
// อ่านผลค้นหาจาก Koha OPAC และระเบียน MARCXML จาก ILS-DI (ฟังก์ชันล้วน ทดสอบได้)
// ใช้เฉพาะข้อมูลสาธารณะ: opac-search.pl และ ilsdi.pl?service=GetRecords — ไม่ต้องใช้รหัสผ่าน Koha

export interface KohaItem {
  callNumber: string | null;
  barcode: string | null;
  branch: string | null;
  itemType: string | null;
}

export interface KohaRecord {
  biblionumber: string;
  title: string;
  author: string | null;
  year: string | null;
  publisher: string | null;
  /** เลขเรียกหนังสือที่ไม่ซ้ำ: จากตัวเล่ม (952 $o) ก่อน แล้วจากระเบียนบรรณานุกรม (090/050/082) */
  callNumbers: string[];
  items: KohaItem[];
  /** หมายเหตุวิทยานิพนธ์ (502) ช่วยยืนยันว่าเป็นเล่มเดียวกัน */
  note: string | null;
}

const decodeXml = (s: string) =>
  s
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&amp;/g, '&');

/** ตัดเครื่องหมายท้ายแบบบรรณารักษ์ ( / : ; , . = ) */
export function cleanMarcValue(value: string | null | undefined): string {
  return (value ?? '').replace(/\s+/g, ' ').trim().replace(/[\s/:;,=.]+$/, '').trim();
}

/** เลข biblionumber จากผลค้นหา (RSS หรือหน้า HTML ของ OPAC) ตามลำดับ ไม่ซ้ำ */
export function extractBiblionumbers(body: string, limit = 10): string[] {
  const ids: string[] = [];
  for (const m of body.matchAll(/biblionumber=(\d+)/g)) {
    if (!ids.includes(m[1])) ids.push(m[1]);
    if (ids.length >= limit) break;
  }
  return ids;
}

type DataField = { tag: string; subfields: { code: string; value: string }[] };

function dataFields(recordXml: string): DataField[] {
  const fields: DataField[] = [];
  for (const m of recordXml.matchAll(/<(?:marc:)?datafield\b[^>]*\btag="(\d{3})"[^>]*>([\s\S]*?)<\/(?:marc:)?datafield>/g)) {
    const subfields = [...m[2].matchAll(/<(?:marc:)?subfield\b[^>]*\bcode="([^"]+)"[^>]*>([\s\S]*?)<\/(?:marc:)?subfield>/g)]
      .map((s) => ({ code: s[1], value: decodeXml(s[2]).trim() }));
    fields.push({ tag: m[1], subfields });
  }
  return fields;
}

const sub = (f: DataField | undefined, ...codes: string[]) =>
  f ? codes.map((c) => f.subfields.find((s) => s.code === c)?.value).filter(Boolean).join(' ') : '';

function controlField(recordXml: string, tag: string): string | null {
  const m = recordXml.match(new RegExp(`<(?:marc:)?controlfield\\b[^>]*\\btag="${tag}"[^>]*>([\\s\\S]*?)</(?:marc:)?controlfield>`));
  return m ? decodeXml(m[1]).trim() : null;
}

const tagText = (xml: string, tag: string) => {
  const m = xml.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`));
  return m ? decodeXml(m[1]).trim() : '';
};

/** ตัวเล่มจากส่วน <items> ของ ILS-DI GetRecords */
function ilsdiItems(block: string): KohaItem[] {
  const items = block.match(/<items>([\s\S]*?)<\/items>/)?.[1] ?? '';
  return [...items.matchAll(/<item>([\s\S]*?)<\/item>/g)].map((m) => ({
    callNumber: cleanMarcValue(tagText(m[1], 'itemcallnumber')) || null,
    barcode: tagText(m[1], 'barcode') || null,
    branch: tagText(m[1], 'homebranchname') || tagText(m[1], 'homebranch') || tagText(m[1], 'holdingbranchname') || null,
    itemType: tagText(m[1], 'itype') || null,
  }));
}

/** แปลงระเบียน MARCXML 1 ระเบียน (+ ตัวเล่มจาก ILS-DI ถ้ามี) */
function toRecord(marc: string, fallbackId: string, extraItems: KohaItem[]): KohaRecord | null {
  const fields = dataFields(marc);
  const first = (tag: string) => fields.find((f) => f.tag === tag);
  const all = (tag: string) => fields.filter((f) => f.tag === tag);
  const biblionumber = sub(first('999'), 'c') || fallbackId || controlField(marc, '001') || '';
  const title = [sub(first('245'), 'a'), sub(first('245'), 'b')].map(cleanMarcValue).filter(Boolean).join(' : ');
  if (!title && !biblionumber) return null;
  const pub = first('264') ?? first('260');
  const marcItems: KohaItem[] = all('952').map((f) => ({
    callNumber: cleanMarcValue(sub(f, 'o')) || null,
    barcode: sub(f, 'p') || null,
    branch: sub(f, 'a') || null,
    itemType: sub(f, 'y') || null,
  }));
  const items = extraItems.length > 0 ? extraItems : marcItems;
  const bibCall = ['090', '050', '082', '092', '099']
    .map((tag) => cleanMarcValue(tag === '082' ? sub(first(tag), 'a') : sub(first(tag), 'a', 'b')))
    .find(Boolean);
  return {
    biblionumber,
    title,
    author: cleanMarcValue(sub(first('100') ?? first('110') ?? first('700'), 'a')) || null,
    year: cleanMarcValue(sub(pub, 'c')).replace(/^[[c©]+|\]$/g, '') || null,
    publisher: cleanMarcValue(sub(pub, 'b')) || null,
    callNumbers: Array.from(new Set([...items.map((it) => it.callNumber), bibCall].filter((c): c is string => Boolean(c)))),
    items,
    note: cleanMarcValue(sub(first('502'), 'a', 'b', 'c', 'd', 'g')) || null,
  };
}

/**
 * แปลงคำตอบ GetRecords เป็นรายการ รองรับ 2 รูปแบบ:
 *  - ILS-DI ของ Koha: <record><biblionumber/><marcxml>(MARCXML ที่ escape ไว้)</marcxml><items>...</items></record>
 *  - MARCXML ตรง (<record xmlns="http://www.loc.gov/MARC21/slim">...)
 */
export function parseKohaRecords(xml: string, ids: string[] = []): KohaRecord[] {
  const out: KohaRecord[] = [];
  if (/<marcxml>/.test(xml)) {
    // แยกเนื้อหา MARC ออกก่อน (อาจ escape ไว้หรือเป็น CDATA ที่มี <record> ซ้อนอยู่) แล้วค่อยแบ่งตาม <record> ชั้นนอก
    const marcs: string[] = [];
    const outer = xml.replace(/<marcxml>([\s\S]*?)<\/marcxml>/g, (_, raw: string) => {
      const inner = raw.match(/^\s*<!\[CDATA\[([\s\S]*)\]\]>\s*$/)?.[1] ?? decodeXml(raw);
      marcs.push(inner);
      return `<marcxml>@@${marcs.length - 1}@@</marcxml>`;
    });
    let n = 0;
    for (const m of outer.matchAll(/<record>([\s\S]*?)<\/record>/g)) {
      const block = m[1];
      const idx = block.match(/<marcxml>@@(\d+)@@<\/marcxml>/)?.[1];
      if (idx === undefined) continue;
      const own = block.replace(/<items>[\s\S]*?<\/items>/, '');
      const rec = toRecord(marcs[Number(idx)], tagText(own, 'biblionumber') || ids[n] || '', ilsdiItems(block));
      n++;
      if (rec) out.push(rec);
    }
    return out;
  }
  const blocks = [...xml.matchAll(/<(?:marc:)?record\b[^>]*>([\s\S]*?)<\/(?:marc:)?record>/g)].map((m) => m[1]);
  blocks.forEach((block, i) => {
    const rec = toRecord(block, ids[i] ?? '', []);
    if (rec) out.push(rec);
  });
  return out;
}

// ค้นผ่านหน้าเว็บ OPAC ปกติ (ไม่ใช้ format=rss: Koha ของมหาวิทยาลัยตอบ 403 กับการค้นแบบ RSS)

export type KohaSearchBy = 'title' | 'author';

/** URL ค้นด้วยชื่อเรื่อง (idx=ti) หรือชื่อผู้แต่ง (idx=au) */
export function kohaSearchUrl(base: string, q: string, by: KohaSearchBy = 'title'): string {
  return `${base}/cgi-bin/koha/opac-search.pl?idx=${by === 'author' ? 'au' : 'ti'}&q=${encodeURIComponent(q)}`;
}

/** ค้นแล้วพบรายการเดียว Koha จะพาไปหน้า opac-detail.pl ทันที — อ่าน biblionumber จาก URL ปลายทาง */
export function biblionumberFromDetailUrl(url: string): string | null {
  return /opac-detail\.pl\?(?:[^#]*&)?biblionumber=(\d+)/.exec(url)?.[1] ?? null;
}

/** URL ค้นหาแบบทุกช่อง (ใช้เมื่อค้นด้วยชื่อเรื่องแล้วไม่พบ) */
export function kohaKeywordSearchUrl(base: string, q: string): string {
  return `${base}/cgi-bin/koha/opac-search.pl?q=${encodeURIComponent(q)}`;
}

/** แนบรหัสยกเว้น fail2ban (ถ้าตั้งไว้) ท้าย URL ค้นหา */
export const withKohaAccessKey = (url: string, key: string | null) =>
  key ? `${url}${url.includes('?') ? '&' : '?'}nbuir_key=${encodeURIComponent(key)}` : url;

export const kohaRecordsUrl = (base: string, ids: string[]) =>
  `${base}/cgi-bin/koha/ilsdi.pl?service=GetRecords&id=${ids.map(encodeURIComponent).join('+')}`;

export const kohaDetailUrl = (base: string, biblionumber: string) =>
  `${base}/cgi-bin/koha/opac-detail.pl?biblionumber=${encodeURIComponent(biblionumber)}`;
