import { describe, expect, it } from 'vitest';
import { ingest, joinClasses, joinItems, splitItem } from '../src/core/ingest.ts';
import { alike, classLikeness, findClass } from '../src/core/match.ts';
import { emptyState, type Klass, viewAll } from '../src/core/model.ts';
import { at, sees, student } from './help.ts';

const d = (date: string) => ({ due: { date } });
const verdict = (a: string, b: string, da = '2026-10-15', db = da) =>
  alike({ title: a, ...d(da) }, { title: b, ...d(db) }).verdict;

describe('the same work under two names', () => {
  it.each([
    ['Unit 3 HW 2', 'Homework 2 (Unit 3)'],
    ['Read Ch. 1-5', 'Read Chapters 1-5 (QUIZ)'.replace(' (QUIZ)', '')],
    ['Worksheet 4.2', 'WS 4.2'],
    ['Cell Membrane Lab', 'cell membrane lab'],
    [
      'AP Biology Unit 3 Cellular Energetics Practice Problems',
      'AP Biology Unit 3 Cellular Energetics Practice Pro',
    ],
  ])('%s = %s', (a, b) => expect(verdict(a, b)).toBe('same'));

  it.each([
    ['HW 2', 'HW 3'],
    ['Unit 3 HW 2', 'Unit 3 HW 4'],
    ['Ch 4 worksheet part A', 'Ch 4 worksheet part B'],
    ['Lab safety', 'Vocabulary list'],
  ])('%s is not %s', (a, b) => expect(verdict(a, b)).toBe('different'));

  it.each([
    ['Unit 3 HW 2', 'HW 2 - Unit 3 Stoich'],
    ['Unit 3 Homework', 'Unit 3 Homework 2'],
    ['Unit 3 Vocab', 'Unit 3 Vocab Sentences'],
    ['Essay draft', 'Essay peer review'],
    ['Lab 3 prelab', 'Lab 3 report'],
    ['Unit 2 review', 'Unit 2 test'],
    ['Read Ch. 1-5', 'Read Ch. 1-5 QUIZ'],
  ])('asks about %s and %s', (a, b) => expect(verdict(a, b)).toBe('ask'));
});

describe('classes', () => {
  const c = (id: string, name: string): Klass => ({ id, name, aliases: [] });
  it('sees through periods and long names', () => {
    expect(classLikeness('AP Biology - Period 2', 'AP Bio')).toBe(1);
    expect(classLikeness('US History I-II', 'U.S. History I-II (2026-27)')).toBe(1);
    expect(classLikeness('AP Biology', 'Biology')).toBeLessThan(0.6);
    expect(classLikeness('Spanish 2', 'Spanish 3')).toBe(0);
  });
  it('lets a short typed name find its class, unless two fit', () => {
    const one = [c('1', 'Honors Chemistry'), c('2', 'AP English Literature')];
    expect(findClass(one, 'chem', 'hand')?.id).toBe('1');
    expect(findClass(one, 'chem', 'classroom')).toBeNull();
    expect(findClass([...one, c('3', 'Chemistry Lab')], 'chem', 'hand')).toBeNull();
  });
});

describe('reading the same page again', () => {
  const first = student([
    sees('classroom', 'Cell lab', {
      due: { date: '2026-10-15', time: '08:00' },
      text: 'Bring gloves',
    }),
  ]);
  it('adds nothing twice and keeps what the student did', () => {
    first.items[0]!.fraction = 0.5;
    const r = ingest(
      first,
      [sees('classroom', 'Cell lab', { due: { date: '2026-10-15', time: '08:00' } })],
      at('20:00'),
    );
    expect(r).toMatchObject({ added: [], updated: 1 });
    expect(r.state.items[0]).toMatchObject({
      fraction: 0.5,
      sightings: [{ text: 'Bring gloves' }],
    });
  });
  it('notices a moved date', () => {
    const r = ingest(
      first,
      [sees('classroom', 'Cell lab', { due: { date: '2026-10-19', time: '08:00' } })],
      at('20:00'),
    );
    expect(r.moved).toEqual([first.items[0]!.id]);
    expect(r.state.items).toHaveLength(1);
  });
  it('treats a weekly warm-up as new each week', () => {
    const w = student([sees('classroom', 'Daily warm up', { due: { date: '2026-10-13' } })]);
    const r = ingest(
      w,
      [sees('classroom', 'Daily warm up', { due: { date: '2026-10-14' } })],
      at('20:00'),
    );
    expect(r.state.items).toHaveLength(2);
  });
  it('follows an id through a new title', () => {
    const k = student([sees('classroom', 'Lab', { key: 'x1' })]);
    const r = ingest(k, [sees('classroom', 'Lab: osmosis', { key: 'x1' })], at('20:00'));
    expect(r.state.items).toHaveLength(1);
    expect(viewAll(r.state, at('20:00'))[0]?.title).toBe('Lab: osmosis');
  });
});

describe('two systems, one list', () => {
  it('joins, takes the traps from either side, and the earliest date', () => {
    const s = student([
      sees('classroom', 'Read Ch. 1-5', { due: { date: '2026-10-16', time: '23:59' } }),
      sees('campus', 'Read Ch. 1-5', {
        due: { date: '2026-10-15', time: '10:20' },
        text: 'There will be a quiz.',
        points: 20,
      }),
    ]);
    const [v, ...rest] = viewAll(s, at('18:00'));
    expect(rest).toEqual([]);
    expect(v).toMatchObject({
      due: { date: '2026-10-15', time: '10:20' },
      points: 20,
      flags: ['quiz'],
      sources: ['classroom', 'campus'],
    });
    expect(v?.dateClash).toBeDefined();
    expect(v?.quotes.find((q) => q.what === 'quiz')).toMatchObject({
      quote: 'quiz',
      source: 'campus',
    });
  });
  it("a friend's date never beats a teacher's", () => {
    const s = student([
      sees('classroom', 'Map quiz', { due: { date: '2026-10-15' } }),
      sees('friend', 'Map quiz', { due: { date: '2026-10-14' } }),
    ]);
    expect(viewAll(s, at('18:00'))[0]?.due?.date).toBe('2026-10-15');
  });
  it('can be joined and split by hand, and remembers', () => {
    const s = student([sees('classroom', 'HW 12'), sees('campus', 'Ch 4 #1-20 odd')]);
    const j = joinItems(s, s.items[0]!.id, s.items[1]!.id);
    expect(j.items).toHaveLength(1);
    const back = splitItem(j, j.items[0]!.id);
    expect(back.items).toHaveLength(2);
    expect(Object.keys(back.pairs)).toHaveLength(1);
  });
  it('joining two classes joins their work', () => {
    const s = student([
      sees('classroom', 'Lab 2', { className: 'Bio P2', due: { date: '2026-10-15' } }),
      sees('campus', 'Lab 2', { className: 'AP Biology', due: { date: '2026-10-15' } }),
    ]);
    expect(s.classes).toHaveLength(2);
    const j = joinClasses(s, s.classes[1]!.id, s.classes[0]!.id);
    expect(j.items).toHaveLength(1);
    expect(j.classes).toHaveLength(1);
    expect(
      ingest(j, [sees('classroom', 'Lab 3', { className: 'Bio P2' })], at('19:00')).state.classes,
    ).toHaveLength(1);
  });
  it('starts empty', () => expect(viewAll(emptyState(), at('18:00'))).toEqual([]));
});
