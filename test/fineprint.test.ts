import { describe, expect, it } from 'vitest';
import { expandList, finePrint } from '../src/core/fineprint.ts';

describe('counting the work', () => {
  it.each([
    ['p. 214 #1-29 odd', 15, 'problem'],
    ['p. 214 1-29 odd', 15, 'problem'],
    ['Pg 88 #2–20 evens', 10, 'problem'],
    ['HW 3.2: #1-9, 11-29 odd', 15, 'problem'],
    ['#1-29 odd, 30, 32', 17, 'problem'],
    ['problems 1-10 except 4 and 7', 8, 'problem'],
    ['Exercises 12-20 (skip 14)', 8, 'problem'],
    ['#3a-c, 4b', 4, 'problem'],
    ['#1-30 every third', 10, 'problem'],
    ['Do 12 problems from the packet', 12, 'problem'],
    ['p. 20 #1-5, p. 24 #1-8', 13, 'problem'],
    ['Answer questions 1 through 6', 6, 'question'],
    ['10 MCQs on AP Classroom', 10, 'question'],
    ['Read pp. 40-62', 23, 'page'],
    ['Read pages 214-18', 5, 'page'],
    ['Read 40–62', 23, 'page'],
    ['Read Ch. 1-5 of the novel', 5, 'chapter'],
    ['Read chapters 3 and 4', 2, 'chapter'],
    ['Define 25 vocab words', 25, 'term'],
    ['Make ten slides', 10, 'slide'],
  ])('%s', (text, n, kind) => {
    const f = finePrint(text);
    expect([f.units.length, f.unitKind]).toEqual([n, kind]);
  });

  it('counts a list once when the instructions repeat the title', () => {
    expect(finePrint('p. 214 #1-29 odd', 'Do p. 214 #1-29 odd. Show work.').units).toHaveLength(15);
    expect(finePrint('HW', 'p. 20 #1-5 and p. 24 #1-5').units).toHaveLength(10);
  });

  it.each([
    ['p. 214 #1-29 odd. No calculator until #20.', 15],
    ['#1-10, see #4 for an example', 10],
    ['#1-10. Draw a graph for #7', 10],
    ['#1-10 and #14', 11],
    ['#1-10. Also #14', 11],
  ])('a number mentioned in passing is not more work: %s', (text, n) => {
    expect(finePrint(text).units).toHaveLength(n);
  });

  it('knows what a hurried reader would think', () => {
    expect(finePrint('p. 214 #1-29 odd')).toMatchObject({ looksLike: 29 });
    expect(finePrint('Read pp. 40-62').looksLike).toBeUndefined();
  });

  it('takes the steps a teacher listed', () => {
    const f = finePrint(
      'Cell model',
      'To do:\n1. Sketch the cell\n2. Label ten parts\n3. Colour it',
    );
    expect(f.units).toEqual(['Sketch the cell', 'Label ten parts', 'Colour it']);
    expect(f.unitKind).toBe('step');
  });

  it('treats words as an amount, not as things to tick', () => {
    expect(finePrint('Rhetorical analysis essay, 1,200 words')).toMatchObject({
      words: 1200,
      units: [],
      kind: 'write',
    });
    expect(finePrint('Reflection 300-500 words').words).toBe(400);
    expect(finePrint('Write a 2-3 page essay')).toMatchObject({ writtenPages: 2.5, units: [] });
    expect(finePrint('Read for 20 minutes').givenMinutes).toBe(20);
  });

  it.each(['Unit 3 HW 2', 'Lab 4', 'Chapter 4 quiz', 'WS 4.2', 'AP Bio 2026'])(
    'does not count "%s"',
    (t) => {
      expect(finePrint(t).units).toEqual([]);
    },
  );

  it('stays small on silly input', () => {
    expect(finePrint('#1-9999').units.length).toBe(400);
    expect(expandList('9-3')).toBeNull();
    const start = Date.now();
    finePrint('1, '.repeat(20000), `# ${'1-'.repeat(20000)}`);
    expect(Date.now() - start).toBeLessThan(1500);
  });
});

describe('what the title hides', () => {
  it('spots a quiz in a reading, and quotes it', () => {
    const f = finePrint('Read Ch. 1-5 (QUIZ)');
    expect(f.flags).toEqual(['quiz']);
    expect(f.kind).toBe('quiz');
    const e = f.evidence.find((x) => x.what === 'quiz');
    expect('Read Ch. 1-5 (QUIZ)'.slice(e?.start, e?.end)).toBe('QUIZ');
  });
  it.each([
    ['Syllabus, get it signed', 'person'],
    ['Lab with a partner', 'person'],
    ['Interview your grandparent', 'person'],
    ['Bring a poster board', 'bring'],
    ['Handwritten notes', 'paper'],
    ['Turn in at the beginning of class', 'in-class'],
    ['Extra credit crossword', 'optional'],
  ])('%s', (t, flag) => {
    expect(finePrint(t).flags).toContain(flag);
  });
  it.each(['Quizlet set 4', 'Test corrections', 'practice test 2', 'Collect test tubes'])(
    'no quiz in "%s"',
    (t) => {
      expect(finePrint(t).flags).not.toContain('quiz');
    },
  );
});
