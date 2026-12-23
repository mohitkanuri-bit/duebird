import { useEffect, useRef, useState } from 'preact/hooks';
import { estimate } from '../core/estimate.ts';
import { finePrint, sayUnits } from '../core/fineprint.ts';
import { ingest } from '../core/ingest.ts';
import { type State, viewAll } from '../core/model.ts';
import { readLoose } from '../core/read/loose.ts';
import { logicalDay, sayDue, sayMinutes, type Wall } from '../core/time.ts';
import { startSample, update } from './db.ts';
import { Restore } from './me.tsx';
import { sampleState } from './sample.ts';
import { Sky } from './sky.tsx';
import { focusTop, PREVIEW, TOUCH } from './ui.tsx';

const EXAMPLES = [
  'chem p. 214 #1-29 odd due tomorrow',
  'english read ch 1-5 (QUIZ) due friday',
  'history essay 800-1000 words due next monday',
];

/** The first screen does the trick before it asks for anything. */
export function Welcome({ state, now }: { state: State; now: Wall }) {
  const [line, setLine] = useState('');
  const page = line.trim()
    ? readLoose(line, { now, dayFirst: state.settings.dayFirst }, 'hand')
    : null;
  const s = page?.sightings[0];
  const print = s ? finePrint(s.title) : null;
  const trial = s ? ingest(state, [s], now).state : null;
  const view = trial ? viewAll(trial, now)[0] : undefined;
  const minutes = view && trial ? estimate(view, trial).left : 0;
  const form = useRef<HTMLFormElement>(null);
  const showing = Boolean(s);
  useEffect(() => {
    // On a phone the keyboard covers the lower half, and with it the answer.
    if (showing && TOUCH) form.current?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }, [showing]);
  const add = () => {
    if (page?.sightings.length) update((x) => ingest(x, page.sightings, now).state);
    focusTop();
  };
  return (
    <>
      <Sky
        mood="welcome"
        title="Am I done for tonight?"
        birds={[
          { id: 'a', minutes: 25, label: '' },
          { id: 'b', minutes: 60, label: '' },
          { id: 'c', minutes: 12, label: '' },
        ]}
      >
        <p class="sub">
          Your school answers that on five different pages. Duebird puts them on one, and only says
          yes when it has checked.
        </p>
      </Sky>
      <main class="paper">
        <form
          class="first"
          ref={form}
          onSubmit={(e) => {
            e.preventDefault();
            add();
          }}
        >
          <label class="big">
            Type one piece of homework, the way your teacher wrote it
            <input
              type="text"
              autocomplete="off"
              value={line}
              placeholder={EXAMPLES[0]}
              onInput={(e) => setLine(e.currentTarget.value)}
            />
          </label>
          {!line && (
            <p class="tries">
              Or try{' '}
              {EXAMPLES.map((x) => (
                <button type="button" class="plain" key={x} onClick={() => setLine(x)}>
                  {x}
                </button>
              ))}
            </p>
          )}
          {s && print && (
            <div class="reading" aria-live="polite">
              <p class="title">
                {s.title}
                {s.className && <span class="meta"> {s.className}</span>}
              </p>
              {print.units.length > 0 && print.unitKind && (
                <>
                  <p class="claim">
                    {print.looksLike
                      ? `That is ${sayUnits(print.units.length, print.unitKind)}, not ${print.looksLike}.`
                      : `That is ${sayUnits(print.units.length, print.unitKind)}.`}
                  </p>
                  <div class="grid" aria-hidden="true">
                    {print.units.slice(0, 60).map((u) => (
                      <span class="unit" key={u}>
                        {u.replace(/^(p\.|page|slide|Ch\.|chapter) /, '')}
                      </span>
                    ))}
                  </div>
                </>
              )}
              {print.flags.includes('quiz') && <p class="claim">And there is a quiz in it.</p>}
              <p class="meta">
                {s.due ? `Due ${sayDue(s.due, logicalDay(now))}. ` : 'No date yet. '}
                About {sayMinutes(minutes)}, until you try three and know better.
              </p>
              {page && page.sightings.length > 1 && (
                <p class="meta">
                  Also{' '}
                  {page.sightings
                    .slice(1)
                    .map((x) => x.title)
                    .join(', ')}
                  , each with its own date.
                </p>
              )}
              <button type="submit" class="main">
                Put it on my list
              </button>
            </div>
          )}
        </form>
        <section class="ways">
          <div>
            <h2>See a whole week first</h2>
            <p>A made-up student with two school systems that don't agree. Everything works.</p>
            <button type="button" class="soft" onClick={() => startSample(sampleState(now))}>
              Open the sample week
            </button>
          </div>
          <div>
            <h2>Bring in your own</h2>
            <p>
              Copy your Google Classroom or Infinite Campus page and paste it. No sign-in, no app,
              no permission needed.
            </p>
            <div class="actions">
              <a class="soft" href="#add">
                Paste a school page
              </a>
              {!PREVIEW && <Restore state={state} />}
            </div>
          </div>
        </section>
        <p class="small">
          Free and open source. Your list never leaves this device. It helps you do the work and
          never does it for you.
        </p>
      </main>
    </>
  );
}
