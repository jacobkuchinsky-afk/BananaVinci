// The Script tab (what you say, and what is on screen meanwhile) and the teleprompter over the viewer.
import { Fragment, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { toggleRehearsal, useListener } from '../../engine/listener';
import { openVoicePanel, startVoice, stopVoice, useVoice } from '../../engine/voice';
import { splitWords, type Beat } from '../../format/script';
import { currentBeat, goToBeat, setPrompter, useScript } from '../../state/script';
import { useEditor } from '../../state/store';
import { Icon } from '../icons';

/** The words of one beat's `say`, with the ones already said marked (display tokens keep their punctuation). */
function SpokenLine({ beat, first, pos }: { beat: Beat; first: number; pos: number }) {
  let i = first;
  const tokens = beat.say.split(/(\s+)/);
  return (
    <>
      {tokens.map((t, k) => {
        if (/^\s+$/.test(t) || !t) return t;
        const n = splitWords(t).length;
        const said = n > 0 && i + n <= pos;
        const next = n > 0 && i <= pos && pos < i + n;
        i += n;
        return (
          <span key={k} className={`sc-w ${said ? 'said' : ''} ${next ? 'next' : ''}`}>
            {t}
          </span>
        );
      })}
    </>
  );
}

/** Script beats as rows: what is said (left) and what is on screen (right, faded). */
function BeatRows({ big }: { big?: boolean }) {
  const { script, words, pos } = useScript();
  const cur = currentBeat({ words, pos });
  const listRef = useRef<HTMLDivElement>(null);
  const firstWord = (b: number) => words.findIndex((w) => w.beat === b);

  // keep the line being read about a third of the way down
  useLayoutEffect(() => {
    const list = listRef.current;
    const row = list?.querySelector<HTMLElement>(`[data-beat="${cur}"]`);
    if (!list || !row) return;
    const top = row.offsetTop - list.clientHeight * (big ? 0.3 : 0.25);
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    list.scrollTo({ top: Math.max(0, top), behavior: reduce ? 'auto' : 'smooth' });
  }, [cur, big]);

  if (!script) return null;
  return (
    <div className={`sc-list ${big ? 'big' : ''}`} ref={listRef}>
      {script.beats.map((b, i) => (
        <Fragment key={i}>
          {b.heading && <div className="sc-heading">{b.heading}</div>}
          <div data-beat={i} className={`sc-beat ${i === cur ? 'cur' : i < cur ? 'done' : ''}`} onClick={() => goToBeat(i)} title="Start reading from here">
            <div className="sc-say">{b.say ? <SpokenLine beat={b} first={firstWord(i)} pos={pos} /> : <span className="sc-nosay">(no line)</span>}</div>
            <div className="sc-show">{b.show}</div>
          </div>
        </Fragment>
      ))}
      <div className="sc-end" />
    </div>
  );
}

function ListenStatus() {
  const { status, message } = useListener();
  if (status === 'off') return null;
  return (
    <span className={`sc-status ${status}`}>
      {status === 'on' && <HeardDot />}
      {message}
    </span>
  );
}

/** Lights up while recognized words keep matching the script. */
function HeardDot() {
  const heardAt = useScript((s) => s.heardAt);
  const [, redraw] = useState(0);
  const left = 1500 - (performance.now() - heardAt);
  useEffect(() => {
    if (left <= 0) return;
    const t = setTimeout(() => redraw((n) => n + 1), left + 20); // go grey once nothing matched for 1.5 s
    return () => clearTimeout(t);
  }, [heardAt, left]);
  return <span className={`sc-dot ${left > 0 ? 'live' : ''}`} />;
}

export function ScriptPanel() {
  const name = useEditor((s) => s.projectName);
  const { script, error, file, prompter } = useScript();
  const rehearsing = useListener((s) => s.rehearsing);
  const taking = useVoice((s) => s.status === 'countdown' || s.status === 'recording');
  const empty = !script?.beats.length;

  const record = async () => {
    if (taking) return stopVoice();
    await openVoicePanel();
    startVoice();
  };

  return (
    <div className="script">
      <div className="tr-bar">
        <button className={`btn ${taking ? 'rec-on' : 'primary'}`} disabled={empty} onClick={record} title="Record a voice-over take while the script follows you (Space stops)">
          <span className="rec-dot" /> {taking ? 'Stop take' : 'Record take'}
        </button>
        <button className={`btn ${rehearsing ? 'on' : ''}`} disabled={empty || taking} onClick={toggleRehearsal} title="Listen and follow along without recording">
          {rehearsing ? 'Stop rehearsing' : 'Rehearse'}
        </button>
        <label className="sc-toggle" title="Show the script big over the viewer while recording">
          <input type="checkbox" checked={prompter} onChange={(e) => setPrompter(e.target.checked)} /> Teleprompter
        </label>
        <ListenStatus />
        <span className="spacer" />
        {script?.title && <span className="sc-title">{script.title}</span>}
      </div>
      {error && <div className="tr-empty error">The script file has an error: {error}</div>}
      {!error && !script && (
        <div className="tr-empty">
          No script yet. Write what you'll say, and what should be on screen meanwhile, in <code>{file || `${name}.script.yaml`}</code> next to the project file. The format is in <code>docs/SCRIPTS.md</code>.
        </div>
      )}
      {script && (
        <>
          <div className="sc-cols">
            <span>You say</span>
            <span>On screen</span>
          </div>
          <BeatRows />
        </>
      )}
    </div>
  );
}

/** The script, big, over the viewer while a take is running (or while rehearsing). */
export function Teleprompter() {
  const voice = useVoice((s) => s.status);
  const countdown = useVoice((s) => s.countdown);
  const { script, prompter } = useScript();
  const rehearsing = useListener((s) => s.rehearsing);
  const show = prompter && !!script?.beats.length && (voice === 'countdown' || voice === 'recording' || rehearsing);
  if (!show) return null;
  return (
    <div className="prompter" onPointerDown={(e) => e.stopPropagation()}>
      <div className="prompter-bar">
        {voice === 'countdown' ? <span className="prompter-count">{countdown}</span> : voice === 'recording' ? <span className="prompter-rec">REC</span> : <span>Rehearsing</span>}
        <ListenStatus />
        <span className="spacer" />
        <button className="icon-btn" onClick={() => setPrompter(false)} title="Hide the teleprompter (turn it back on in the Script tab)">
          <Icon name="close" size={14} />
        </button>
      </div>
      <BeatRows big />
    </div>
  );
}
