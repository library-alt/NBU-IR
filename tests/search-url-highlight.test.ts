import { describe, expect, it } from 'vitest';
import { containsAny, highlightWords, snippetAround, splitByTerms } from '../app/utils/highlight';
import { buildSearchUrl, parseSearchUrl } from '../app/utils/searchUrl';

describe('search URL', () => {
  it('round-trips a keyword search with extras and page', () => {
    const state = {
      query: 'ภาวะผู้นำ ครู', searchField: 'title', mode: 'Keyword' as const, isExactMatch: false, fetchAll: false,
      extraQueries: [{ operator: 'NOT', field: 'author', text: 'สมชาย~ใจดี' }, { operator: 'AND', field: 'all', text: '  ' }],
    };
    const qs = buildSearchUrl(state, 3);
    expect(qs.startsWith('?q=')).toBe(true);
    const parsed = parseSearchUrl(qs);
    expect(parsed.page).toBe(3);
    expect(parsed.search).toEqual({ ...state, extraQueries: [{ operator: 'NOT', field: 'author', text: 'สมชาย~ใจดี' }] });
  });

  it('handles semantic, exact match, recent items and empty/invalid URLs', () => {
    expect(parseSearchUrl(buildSearchUrl({ query: 'x', searchField: 'major', mode: 'Semantic', isExactMatch: true, fetchAll: false, extraQueries: [] })).search)
      .toMatchObject({ mode: 'Semantic', isExactMatch: true, searchField: 'major' });
    expect(buildSearchUrl({ query: '', searchField: 'all', mode: 'Keyword', isExactMatch: false, fetchAll: true, extraQueries: [] })).toBe('?recent=1');
    expect(parseSearchUrl('?recent=1').search?.fetchAll).toBe(true);
    expect(parseSearchUrl('?id=12')).toEqual({ search: null, page: 1 });
    expect(parseSearchUrl('?q=a&page=-4&x=BAD~all~y').page).toBe(1);
    expect(parseSearchUrl('?q=a&x=BAD~all~y').search?.extraQueries).toEqual([]);
    expect(buildSearchUrl(null)).toBe('');
  });
});

describe('highlight', () => {
  it('splits text into matched parts case-insensitively, longest words first', () => {
    const words = highlightWords(['Leader ship', 'ผู้นำ', 'leader']);
    expect(words).toEqual(['leader', 'ผู้นำ', 'ship']);
    expect(splitByTerms('Leadership ของผู้นำ', words)).toEqual([
      { text: 'Leader', match: true }, { text: 'ship', match: true }, { text: ' ของ', match: false }, { text: 'ผู้นำ', match: true },
    ]);
    expect(splitByTerms('a+b (c)', highlightWords(['(c)', 'a+b']))).toEqual([
      { text: 'a+b', match: true }, { text: ' ', match: false }, { text: '(c)', match: true },
    ]);
  });

  it('finds an abstract snippet around the first match', () => {
    const text = 'ก'.repeat(200) + ' ภาวะผู้นำ ' + 'ข'.repeat(200);
    const snip = snippetAround(text, ['ภาวะผู้นำ'], 10)!;
    expect(snip).toBe('…' + 'ก'.repeat(9) + ' ภาวะผู้นำ ' + 'ข'.repeat(9) + '…');
    expect(snippetAround(text, ['ไม่มี'])).toBeNull();
    expect(containsAny('ABC', ['b'])).toBe(true);
  });
});
