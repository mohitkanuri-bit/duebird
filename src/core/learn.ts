/** Places to learn a topic for free. Search links only: nothing is fetched and nothing is sent until the student taps. */
import type { View } from './model.ts';

export interface Place {
  name: string;
  what: string;
  url: string;
}

type Subject = 'math' | 'science' | 'language' | 'code' | 'human';

const SUBJECTS: [Subject, RegExp][] = [
  ['code', /\b(computer|comp ?sci|cs|programming|java|python)\b/i],
  [
    'math',
    /\b(math|maths|algebra|alg|geometry|geo|calc|calculus|precalc|pre-calc|trig|stat|statistics)\w*\b/i,
  ],
  [
    'science',
    /\b(bio|biology|chem|chemistry|phys|physics|science|anatomy|environmental|astronomy)\w*\b/i,
  ],
  ['language', /\b(spanish|french|german|latin|mandarin|chinese|japanese|hindi|italian)\b/i],
];
const subjectOf = (view: View): Subject =>
  SUBJECTS.find(([, re]) => re.test(view.className))?.[0] ??
  SUBJECTS.find(([, re]) => re.test(view.title))?.[0] ??
  'human';

const NOISE =
  /#\s*[\d\s,–-]+(?:odds?|evens?)?|\b(?:p|pp|pg|pgs|page|pages)\.?\s*\d[\d\s,–-]*|\b\d+\s*[-–]\s*\d+\b|\b(?:hw|homework|worksheet|ws|assignment|due|read|finish|complete|problems?|questions?|quiz|test|exam|unit|chapter|ch|section|packet|review|practice|part|lab|report|essay|notes|study|for|the|a|an|on|and|of|to|odds?|evens?)\b\.?|[\d.#()[\]:,"']+/gi;

/** The topic in a title, or nothing when there is only a number: "HW 3.2" teaches us no topic. */
export function topicOf(view: View): string {
  const from = (t: string) =>
    t
      .replace(NOISE, ' ')
      .replace(/[-–]\s/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  const title = from(view.title);
  if (title.length >= 3) return title.slice(0, 80);
  // "p. 214 #1-29 odd" has no topic, but "Mole ratios. Show your setup." starts with one.
  const first = from(view.text.split(/[.\n;:!?]/)[0] ?? '');
  const n = first.split(' ').length;
  return first.length >= 3 && n <= 5 ? first : '';
}

export function placesFor(view: View, topic: string): Place[] {
  const q = encodeURIComponent(topic.trim());
  if (!q) return [];
  const subject = subjectOf(view);
  const klass = encodeURIComponent(
    `${topic.trim()} ${view.className.replace(/\b(period|per|sec)\b.*$/i, '')}`.trim(),
  );
  const khan = {
    name: 'Khan Academy',
    what: 'Lessons and practice',
    url: `https://www.khanacademy.org/search?page_search_query=${q}`,
  };
  const video = {
    name: 'YouTube',
    what: 'Watch someone explain it',
    url: `https://www.youtube.com/results?search_query=${klass}%20explained`,
  };
  const ck12 = {
    name: 'CK-12',
    what: 'Free textbook pages',
    url: `https://www.ck12.org/search/?q=${q}`,
  };
  const phet = {
    name: 'PhET',
    what: 'Try it in a simulation',
    url: `https://phet.colorado.edu/en/search?q=${q}`,
  };
  const graph = {
    name: 'GeoGebra',
    what: 'Move the graph yourself',
    url: `https://www.geogebra.org/search/${q}`,
  };
  const wiki = {
    name: 'Simple Wikipedia',
    what: 'The short version',
    url: `https://simple.wikipedia.org/w/index.php?search=${q}`,
  };
  return {
    math: [khan, video, graph, ck12],
    science: [khan, phet, ck12, video],
    code: [khan, video, wiki],
    language: [video, wiki],
    human: [wiki, video, khan],
  }[subject];
}
