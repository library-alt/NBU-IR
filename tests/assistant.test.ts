import { describe, expect, it } from 'vitest';
import { normalizeHelpAnswer, normalizeSearchPlan, searchPageHref, stripGenericWords } from '../app/lib/assistant';
import { HELP_TOPICS, helpKnowledgeText } from '../app/lib/help-content';

describe('assistant search plan', () => {
  it('drops generic words so the topic is what gets searched', () => {
    const plan = normalizeSearchPlan({ terms: ['งานวิจัยเกี่ยวกับอากาศ', 'งานวิจัย', 'มลพิษทางอากาศ', 'มลพิษทางอากาศ', 5, ''], keywords: ['การศึกษา', 'สิ่งแวดล้อม'], tip: ' ลองคำพ้อง ' }, 'งานวิจัยอากาศ');
    expect(plan.terms).toEqual(['อากาศ', 'มลพิษทางอากาศ']);
    expect(plan.keywords).toEqual(['สิ่งแวดล้อม']);
    expect(plan.tip).toBe('ลองคำพ้อง');
    expect(plan.concept).toBe('อากาศ มลพิษทางอากาศ');
  });

  it('falls back to the question without its generic prefix', () => {
    expect(normalizeSearchPlan({}, 'อยากได้งานวิจัยเกี่ยวกับแรงจูงใจครู').terms).toEqual(['แรงจูงใจครู']);
    expect(stripGenericWords('research on air quality')).toBe('air quality');
    expect(stripGenericWords('คุณภาพอากาศ')).toBe('คุณภาพอากาศ');
  });

  it('builds search page links', () => {
    expect(searchPageHref('อากาศ OR ฝุ่น')).toBe('/?q=%E0%B8%AD%E0%B8%B2%E0%B8%81%E0%B8%B2%E0%B8%A8+OR+%E0%B8%9D%E0%B8%B8%E0%B9%88%E0%B8%99');
    expect(searchPageHref('x', 'hybrid')).toBe('/?q=x&mode=hybrid');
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
