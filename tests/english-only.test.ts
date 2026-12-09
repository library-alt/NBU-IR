import { describe, expect, it } from 'vitest';
import { thesisToMarc, type MarcDataField, type MarcRecord } from '../app/lib/marc';
import { buildThesisEmbeddingText } from '../app/lib/thesis';
import { displayTitle, displayTitleLang, isEnglishOnly, secondaryTitle, thesisLanguage } from '../app/lib/title';

const field = (r: MarcRecord, tag: string) => r.fields.filter((f) => f.tag === tag) as MarcDataField[];
const options = { siteUrl: 'https://nbu-ir.vercel.app', now: new Date('2026-12-09T00:00:00Z') };

const english = {
  id: 9001,
  title_th: null,
  title_en: 'The Impact of digital marketing on SMEs in Bangkok',
  author: 'Li Wei',
  publish_year: '2568',
  abstract_en: 'This study examines ...',
  subject_headings: 'Marketing -- Research\nSmall business -- Thailand',
};

describe('งานภาษาอังกฤษ (ไม่มีชื่อภาษาไทย)', () => {
  it('ใช้ชื่ออังกฤษเป็นชื่อหลัก และไม่แสดงชื่อรองซ้ำ', () => {
    expect(isEnglishOnly(english)).toBe(true);
    expect(displayTitle(english)).toBe(english.title_en);
    expect(displayTitleLang(english)).toBe('en');
    expect(secondaryTitle(english)).toBeNull();
    expect(thesisLanguage(english)).toBe('eng');
  });

  it('งานภาษาไทยยังแสดงชื่อไทยเป็นหลัก ชื่ออังกฤษเป็นชื่อรอง', () => {
    const th = { title_th: 'การตลาดดิจิทัล', title_en: 'Digital marketing' };
    expect(displayTitle(th)).toBe('การตลาดดิจิทัล');
    expect(secondaryTitle(th)).toBe('Digital marketing');
    expect(thesisLanguage(th)).toBe('tha');
  });

  it('MARC: ภาษา eng, 245 ข้ามคำนำหน้านาม The, ไม่มี 246, หัวเรื่องอังกฤษใน 650', () => {
    const r = thesisToMarc(english, options);
    const f008 = r.fields.find((f) => f.tag === '008') as { value: string };
    expect(f008.value.slice(35, 38)).toBe('eng');
    expect(field(r, '041')[0].subfields[0]).toEqual({ code: 'a', value: 'eng' });
    const f245 = field(r, '245')[0];
    expect(f245.ind2).toBe('4');
    expect(f245.subfields[0].value).toContain('The Impact of digital marketing');
    expect(field(r, '246')).toEqual([]);
    expect(field(r, '650').map((f) => f.subfields[0].value)).toEqual(['Marketing -- Research', 'Small business -- Thailand']);
  });

  it('embedding ใช้ชื่อ/บทคัดย่ออังกฤษเมื่อไม่มีภาษาไทย แต่งานภาษาไทยได้ข้อความเดิม', () => {
    const text = buildThesisEmbeddingText({ title_th: null, title_en: 'Eng title', abstract_th: null, abstract_en: 'Eng abstract' });
    expect(text).toContain('ชื่อเรื่อง: Eng title');
    expect(text).toContain('บทคัดย่อ: Eng abstract');
    expect(buildThesisEmbeddingText({ title_th: 'T', title_en: 'E', abstract_th: 'B', abstract_en: 'X' }))
      .toBe(buildThesisEmbeddingText({ title_th: 'T', abstract_th: 'B' }));
  });
});
