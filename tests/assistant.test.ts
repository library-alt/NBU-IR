import { describe, expect, it } from 'vitest';
import { normalizeHelpAnswer, normalizeSearchPlan, searchPageHref } from '../app/lib/assistant';
import { HELP_TOPICS, helpKnowledgeText } from '../app/lib/help-content';

describe('assistant search plan', () => {
  it('falls back to the question and de-duplicates keywords', () => {
    const plan = normalizeSearchPlan({ query: '  ', keywords: ['แรงจูงใจครู', 'แรงจูงใจครู', 'ขวัญกำลังใจ', 5, '', 'a', 'b', 'c'], tip: ' ลองคำพ้อง ' }, 'แรงจูงใจครู');
    expect(plan.query).toBe('แรงจูงใจครู');
    expect(plan.keywords).toEqual(['ขวัญกำลังใจ', 'a', 'b', 'c']);
    expect(plan.tip).toBe('ลองคำพ้อง');
  });

  it('builds a hybrid search link', () => {
    expect(searchPageHref('การตลาด ออนไลน์')).toBe('/?q=%E0%B8%81%E0%B8%B2%E0%B8%A3%E0%B8%95%E0%B8%A5%E0%B8%B2%E0%B8%94+%E0%B8%AD%E0%B8%AD%E0%B8%99%E0%B9%84%E0%B8%A5%E0%B8%99%E0%B9%8C&mode=hybrid');
  });
});

describe('assistant help answer', () => {
  it('keeps only allowed internal links', () => {
    const r = normalizeHelpAnswer({ answer: 'ไปที่รายการที่ถูกใจ', links: ['/favorites', 'https://evil.example', { href: '/ask' }, '/favorites'] });
    expect(r.links.map((l) => l.href)).toEqual(['/favorites', '/ask']);
  });

  it('gives a safe fallback when the AI returns nothing', () => {
    expect(normalizeHelpAnswer({}).answer).toContain('สำนักหอสมุด');
  });

  it('puts every FAQ into the knowledge text', () => {
    const text = helpKnowledgeText();
    for (const t of HELP_TOPICS) expect(text).toContain(t.question);
  });
});
