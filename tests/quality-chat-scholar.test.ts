import { describe, expect, it } from 'vitest';
import { createAnswerSplitter, readNdjson, SUGGESTION_MARKER } from '../app/lib/chat-stream';
import { reciprocalRankFusion } from '../app/lib/search-facets';
import { buildJsonLd, buildScholarMeta, jsonLdString } from '../app/lib/scholar';
import { normalizePublishYear } from '../app/lib/thesis';
import { resolveAuthority, buildAuthorityLookup, AUTHORITY_FIELDS } from '../app/lib/authority/normalize';
import { buildSearchUrl, parseSearchUrl } from '../app/utils/searchUrl';
import type { Thesis } from '../app/types/thesis';

describe('publish year normalisation', () => {
  it('converts CE years to BE and cleans formats', () => {
    expect(normalizePublishYear('2020')).toBe('2020');
    expect(normalizePublishYear(' 2565 ')).toBe('2565');
    expect(normalizePublishYear('พ.ศ. 2567')).toBe('2567');
    expect(normalizePublishYear('ค.ศ. 1999')).toBe('1999');
    expect(normalizePublishYear('๒๕๖๖')).toBe('2566');
    expect(normalizePublishYear('ไม่ระบุ')).toBe('ไม่ระบุ');
    expect(normalizePublishYear('')).toBeNull();
    expect(normalizePublishYear(null)).toBeNull();
  });
});

describe('research_type authority', () => {
  it('is an authority field and resolves merged variants', () => {
    expect(AUTHORITY_FIELDS).toContain('research_type');
    const lookup = buildAuthorityLookup([
      { field: 'research_type', variant: 'การวิจัยเชิงปริมาณ (Quantitative Research)', preferred: 'การวิจัยเชิงปริมาณ' },
    ]);
    expect(resolveAuthority(lookup, 'research_type', 'การวิจัยเชิงปริมาณ  (Quantitative Research)')).toBe('การวิจัยเชิงปริมาณ');
  });
});

describe('reciprocal rank fusion', () => {
  it('rewards items that rank well in both lists', () => {
    const fused = reciprocalRankFusion([['a', 'b', 'c'], ['d', 'b', 'c']]);
    const order = [...fused.entries()].sort((x, y) => y[1] - x[1]).map(([id]) => id);
    expect(order[0]).toBe('b');
    expect(order).toEqual(['b', 'c', 'a', 'd']);
    expect(fused.get('a')).toBeCloseTo(1 / 61);
  });
});

describe('chat answer streaming', () => {
  it('splits answer text from suggestions even when the marker is cut across chunks', () => {
    const s = createAnswerSplitter();
    const full = `คำตอบ [หน้า 3] จบ\n${SUGGESTION_MARKER}\n1. ข้อหนึ่ง?\n- ข้อสอง?\nข้อสาม?\nข้อสี่?`;
    let shown = '';
    for (let i = 0; i < full.length; i += 3) shown += s.push(full.slice(i, i + 3));
    const { rest, suggestions } = s.finish();
    shown += rest;
    expect(shown).toBe('คำตอบ [หน้า 3] จบ\n');
    expect(suggestions).toEqual(['ข้อหนึ่ง?', 'ข้อสอง?', 'ข้อสาม?']);
  });

  it('never leaks a partial marker and flushes text without a marker', () => {
    const s = createAnswerSplitter();
    expect(s.push('ตอบ ###คำ')).toBe('ตอบ ');
    expect(s.push('ตอบ')).toBe('###คำตอบ');
    expect(s.finish()).toEqual({ rest: '', suggestions: [] });
  });

  it('reads NDJSON events split at arbitrary byte boundaries', async () => {
    const bytes = new TextEncoder().encode('{"type":"delta","text":"สวัสดี"}\n{"type":"done"}\n');
    const body = new ReadableStream<Uint8Array>({
      start(c) {
        for (let i = 0; i < bytes.length; i += 5) c.enqueue(bytes.slice(i, i + 5));
        c.close();
      },
    });
    const events = [];
    for await (const e of readNdjson(body)) events.push(e);
    expect(events).toEqual([{ type: 'delta', text: 'สวัสดี' }, { type: 'done' }]);
  });
});

describe('Google Scholar / JSON-LD', () => {
  const thesis = {
    id: 12, title_th: 'ภาวะผู้นำ</script>', title_en: 'Leadership', author: 'สมชาย ใจดี และ สมหญิง ดีใจ',
    publish_year: '2565', resource_type: 'วิทยานิพนธ์', education_level: 'ระดับปริญญาโท', keywords: 'ภาวะผู้นำ, การบริหาร',
    abstract_th: 'บทคัดย่อ', advisor_1: 'อ. หนึ่ง', drive_url: 'https://drive.google.com/file/d/abc123/view', doi: '10.1234/x',
  } as Thesis;

  it('uses Gregorian years and one author per tag', () => {
    const meta = buildScholarMeta(thesis, 'https://ir.test');
    expect(meta.citation_publication_date).toBe('2022');
    expect(meta.citation_author).toEqual(['สมชาย ใจดี', 'สมหญิง ดีใจ']);
    expect(meta.citation_dissertation_institution).toContain('North Bangkok University');
    expect(meta.citation_pdf_url).toBe('https://drive.google.com/uc?export=download&id=abc123');
    expect(meta.citation_doi).toBe('10.1234/x');
    expect(meta.citation_abstract_html_url).toBe('https://ir.test/thesis/12');
  });

  it('builds a safe Thesis JSON-LD', () => {
    const ld = buildJsonLd(thesis, 'https://ir.test');
    expect(ld['@type']).toBe('Thesis');
    expect(ld.datePublished).toBe('2022');
    expect(ld.inSupportOf).toContain('ปริญญาโท');
    const json = jsonLdString(ld);
    expect(json).not.toContain('</script>');
    expect(JSON.parse(json).name).toBe('ภาวะผู้นำ</script>');
    expect(buildJsonLd({ ...thesis, resource_type: 'รายงานวิจัย' }, 'https://ir.test')['@type']).toBe('ScholarlyArticle');
  });
});

describe('search URL modes', () => {
  it('round-trips hybrid mode and keeps old links as keyword', () => {
    const url = buildSearchUrl({ query: 'ผู้นำ', searchField: 'all', mode: 'Hybrid', extraQueries: [], isExactMatch: false, fetchAll: false });
    expect(url).toBe('?q=%E0%B8%9C%E0%B8%B9%E0%B9%89%E0%B8%99%E0%B8%B3&mode=hybrid');
    expect(parseSearchUrl(url).search?.mode).toBe('Hybrid');
    expect(parseSearchUrl('?q=x').search?.mode).toBe('Keyword');
    expect(parseSearchUrl('?q=x&mode=semantic').search?.mode).toBe('Semantic');
  });
});
