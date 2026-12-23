import { expect, it } from 'vitest';
import { emptyState } from '../src/core/model.ts';
import { parseState } from '../src/core/store.ts';
import { sees, student } from './help.ts';

it('reads back exactly what was saved', () => {
  const s = student([sees('classroom', 'Lab', { due: { date: '2026-10-15' } })]);
  expect(parseState(JSON.stringify(s))).toEqual(s);
  expect(parseState(JSON.stringify(emptyState()))).toEqual(emptyState());
});
it.each([
  ['nonsense', 'not a Duebird backup'],
  ['[]', 'not a Duebird backup'],
  ['{"v":2}', 'newer'],
  ['{"v":1,"items":[]}', 'damaged'],
])('refuses %s', (t, why) => expect(() => parseState(t)).toThrow(why));
it('refuses a link that could run code', () => {
  const s = student([sees('classroom', 'Lab', { url: 'javascript:alert(1)' })]);
  expect(() => parseState(JSON.stringify(s))).toThrow('damaged');
});
