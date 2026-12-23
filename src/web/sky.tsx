import { useEffect, useRef, useState } from 'preact/hooks';

export type Mood = 'busy' | 'almost' | 'clear' | 'welcome';
export interface Perched {
  id: string;
  minutes: number;
  label: string;
}

const W = 400;
const wireY = (x: number) => 104 + 14 * (1 - ((x - W / 2) / (W / 2)) ** 2);

/** One bird, feet at 0,0, facing right. */
export function Bird({ asleep = false, awake = false }: { asleep?: boolean; awake?: boolean }) {
  return (
    <>
      <path class="legs" d="M-3 0v-5M4 0v-5" />
      <path
        class="body"
        d="M-20 -9c-6-1-10-4-12-8 6 1 10 0 13-3C-17-34-8-42 3-42c12 0 19 9 19 20C22-11 14-3 1-3c-9 0-16-2-21-6z"
      />
      <path class="belly" d="M20-15C17-7 10-3 1-3c-5 0-9-.6-13-2C-3-6 8-9 12-19c3-1 6 0 8 4z" />
      <path class="wing" d="M-4-8c-6-2-10-7-10-13 9-1 16 3 19 10-2 2-5 3-9 3z" />
      <path class="beak" d="M20-29l10 4-10 4z" />
      {asleep ? (
        <path class="lid" d="M7-28q3.500 3 7 0" />
      ) : (
        <circle class="eye" cx="11" cy="-28" r={awake ? 5 : 3.6} />
      )}
      {!asleep && <circle class="pupil" cx={awake ? 11 : 12} cy="-28" r={awake ? 2.5 : 1.9} />}
    </>
  );
}

const STARS = [
  [22, 24],
  [61, 52],
  [98, 16],
  [140, 38],
  [178, 12],
  [226, 30],
  [262, 58],
  [301, 20],
  [338, 44],
  [380, 14],
  [44, 78],
  [318, 76],
  [204, 64],
  [120, 70],
];

export function Sky({
  mood,
  birds,
  title,
  children,
  onPick,
}: {
  mood: Mood;
  birds: Perched[];
  title: string;
  children?: preact.ComponentChildren;
  onPick?: (id: string) => void;
}) {
  // A bird whose work is done stays drawn for a moment, so it can be seen leaving.
  const before = useRef<{ list: Perched[]; at: Map<string, number> }>({ list: [], at: new Map() });
  const [leaving, setLeaving] = useState<(Perched & { x: number })[]>([]);
  const shown = birds.slice(0, 9);
  const xs = new Map(shown.map((b, i) => [b.id, (W * (i + 1)) / (shown.length + 1)]));
  const ids = shown.map((b) => b.id).join();
  useEffect(() => {
    const gone = before.current.list
      .filter((b) => !xs.has(b.id))
      .map((b) => ({ ...b, x: before.current.at.get(b.id) ?? W / 2 }));
    before.current = { list: shown, at: xs };
    if (!gone.length) return;
    setLeaving(gone);
    const t = setTimeout(() => setLeaving([]), 1800);
    return () => clearTimeout(t);
  }, [ids]);

  const size = (m: number) => Math.min(1.35, 0.72 + m / 110) * (shown.length > 6 ? 0.78 : 1);
  return (
    <header class={`sky ${mood}`}>
      <div class="night" aria-hidden="true" />
      <div class="say">
        <h1>{title}</h1>
        {children}
      </div>
      <svg viewBox={`0 0 ${W} 132`} aria-hidden="true" class="wire">
        <g class="stars">
          {STARS.map(([x, y], i) => (
            <circle key={`${x}`} cx={x} cy={y} r={i % 3 === 0 ? 1.3 : 0.8} />
          ))}
        </g>
        <path
          class="line"
          d={`M-900 52Q-300 62 0 ${wireY(0)}Q${W / 2} ${wireY(W / 2) + 14} ${W} ${wireY(W)}Q${W + 300} 62 ${W + 900} 52`}
        />
        {shown.map((b) => {
          const x = xs.get(b.id) ?? 0;
          return (
            // biome-ignore lint/a11y: a shortcut for pointers; the list below does the same for everyone
            <g
              key={b.id}
              class="perch"
              style={{ transform: `translate(${x}px, ${wireY(x)}px) scale(${size(b.minutes)})` }}
              onClick={() => onPick?.(b.id)}
            >
              <title>{b.label}</title>
              <g class="hop">
                <Bird />
              </g>
            </g>
          );
        })}
        {leaving.map((b) => (
          <g
            key={`gone-${b.id}`}
            style={{ transform: `translate(${b.x}px, ${wireY(b.x)}px) scale(${size(b.minutes)})` }}
          >
            <g class="fly">
              <Bird />
            </g>
          </g>
        ))}
        {mood === 'almost' && (
          <g
            class={leaving.length ? 'arrive' : ''}
            style={{ transform: `translate(${W / 2}px, ${wireY(W / 2)}px) scale(1.150)` }}
          >
            <Bird awake />
          </g>
        )}
        {mood === 'clear' && (
          <g
            class="settle"
            style={{ transform: `translate(${W * 0.76}px, ${wireY(W * 0.76)}px) scale(0.900)` }}
          >
            <Bird asleep />
          </g>
        )}
      </svg>
    </header>
  );
}
