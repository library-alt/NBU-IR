import { describe, expect, it } from 'vitest';
import { toLibraryTitleCase } from '../app/lib/title-case';

describe('toLibraryTitleCase', () => {
  it('fixes all-caps titles, keeping known proper nouns', () => {
    expect(toLibraryTitleCase('QUALITY OF LIFE OF SOLDIERS IN THE 1ST BATTALION, ANTI-AIRCRAFT ARTILLERY REGIMENT, BANGKOK'))
      .toBe('Quality of life of soldiers in the 1st battalion, anti-aircraft artillery regiment, Bangkok');
    expect(toLibraryTitleCase('INTEGRATED MANAGEMENT TO REDUCE AIR POLLUTION FROM VEHICLES IN BANGKOK, THAILAND'))
      .toBe('Integrated management to reduce air pollution from vehicles in Bangkok, Thailand');
  });

  it('capitalizes the word after a leading article', () => {
    expect(toLibraryTitleCase('A STUDY OF JOB BURNOUT IN CHINA')).toBe('A Study of job burnout in China');
    expect(toLibraryTitleCase('the effect of social media on students')).toBe('The Effect of social media on students');
    expect(toLibraryTitleCase('An Analysis Of Marketing Strategy')).toBe('An Analysis of marketing strategy');
  });

  it('fixes Title Case Every Word', () => {
    expect(toLibraryTitleCase('Factors Affecting The Purchase Intention Of Consumers In Bangkok'))
      .toBe('Factors affecting the purchase intention of consumers in Bangkok');
  });

  it('keeps proper nouns the AI already set in sentence case', () => {
    const t = 'Preparing for a good quality of life after retirement for Royal Thai Air Force Operations Department, Bangkok';
    expect(toLibraryTitleCase(t)).toBe(t);
    expect(toLibraryTitleCase('marketing strategy of Shopee')).toBe('Marketing strategy of Shopee');
  });

  it('leaves empty and non-English titles alone', () => {
    expect(toLibraryTitleCase('')).toBe('');
    expect(toLibraryTitleCase(null)).toBe('');
    expect(toLibraryTitleCase('การศึกษา')).toBe('การศึกษา');
  });
});
