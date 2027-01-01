// The tour (`src/tour/` chooses the views, `scene/show.ts` plays them): one view after another, each with a caption. Space pauses, the arrows
// go back and on, Esc leaves; a click stops there and selects what's shown.

import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import type { CityDoc } from '../doc/types.js';
import { pieceNames } from '../naming/nameOf.js';
import type { CityScene } from '../scene/cityScene.js';
import type { Settings } from '../storage/settings.js';
import type { Path } from '../scene/show.js';
import { Director, type Chosen } from '../tour/director.js';
import { factsOf } from '../tour/facts.js';
import type { On } from '../tour/finders.js';
import styles from './editor.module.css';

/** views chosen before they're wanted, so they can be made ready */
const AHEAD = 2;

interface Player { go(by: 1 | -1): void; pause(on: boolean): void; leave(to: On | null): void }

export function Tour({ scene, doc, settings, onLeave }: { scene: RefObject<CityScene | null>; doc: CityDoc; settings: Settings; onLeave(to: On | null): void }) {
  const [view, setView] = useState<Chosen['view'] | null>(null), [paused, setPaused] = useState(false), [idle, setIdle] = useState(false), [none, setNone] = useState(false);
  const player = useRef<Player | null>(null), set = useRef(settings);
  useEffect(() => { set.current = settings; }, [settings]);
  const names = useMemo(() => pieceNames(doc), [doc.tree]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const s = scene.current!, calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    let director: Director | null = null, frame = 0, over = false;
    /** the views so far, those gone back from included; the one shown; and whether the next is to show as soon as it's chosen */
    const views: Chosen[] = [], paths: Path[] = [];
    const pathOf = ({ way }: Chosen): Path => { const moves = set.current.tourMoves && !calm; return { at: t => way.at(moves ? t : 0.5), low: !!way.low }; };
    let at = -1, wanted = true, choosing: ReturnType<Director['next']> | null = null;
    const show = (i: number) => {
      at = i;
      const v = views[i].view;
      s.showNext(paths.slice(i, i + 1 + AHEAD));
      s.show({ path: paths[i], seconds: set.current.tourSeconds, begun: () => setView(v), done: () => go(1) });
    };
    const go = (by: 1 | -1) => {
      if (at + by < 0) return;
      if (at + by < views.length) { wanted = false; show(at + by); } else wanted = true;
    };
    // One way to see one view is tried each frame, so what's showing goes on moving smoothly.
    const step = () => {
      if (over) return;
      frame = requestAnimationFrame(step);
      if (!director) {
        const sight = s.sight();
        if (sight) director = new Director(factsOf(doc.tree, names, sight.ground), () => s.sight()?.lens ?? sight.lens, Math.random);
        return;
      }
      if (views.length > at + AHEAD) return;
      const r = (choosing ??= director.next()).next();
      if (!r.done) return;
      choosing = null;
      if (!r.value) { setNone(true); cancelAnimationFrame(frame); return; }
      views.push(r.value); paths.push(pathOf(r.value));
      if (wanted) { wanted = false; show(at + 1); } else s.showNext(paths.slice(Math.max(0, at), at + 1 + AHEAD));
    };
    frame = requestAnimationFrame(step);
    let stays = false;
    player.current = { go, pause: p => s.pauseShow(p), leave: to => { stays = !!to; onLeave(to); } };
    return () => { over = true; cancelAnimationFrame(frame); s.show(null, stays); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const pause = (p: boolean) => { setPaused(p); player.current?.pause(p); };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // (the editor's own keys rest meanwhile)
      e.stopPropagation();
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'Escape') player.current?.leave(null);
      else if (e.key === ' ') pause(!paused);
      else if (e.key === 'ArrowRight') player.current?.go(1);
      else if (e.key === 'ArrowLeft') player.current?.go(-1);
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [paused]);

  // The buttons, and the cursor, go away while the mouse is still.
  const timer = useRef(0);
  const rest = () => { window.clearTimeout(timer.current); timer.current = window.setTimeout(() => setIdle(true), 2500); };
  useEffect(() => { rest(); return () => window.clearTimeout(timer.current); }, []);

  return (
    <div className={`${styles.tour} ${idle && !paused ? styles.tourIdle : ''}`} onPointerMove={() => { setIdle(false); rest(); }} onClick={() => player.current?.leave(view?.on ?? null)}>
      {none && <div className={styles.tourCaption}><div className={styles.tourTitle}>Nothing to see yet</div><div>This city has nothing the tour can show clearly.</div></div>}
      {!none && !view && <div className={styles.tourCaption}>Getting the first view ready…</div>}
      {settings.captions && view && <div key={`${view.on.id}|${view.on.part ?? ''}`} className={styles.tourCaption} aria-live="polite"><div className={styles.tourTitle}>{view.title}</div><div>{view.line}</div></div>}
      <div className={styles.tourButtons} onClick={e => e.stopPropagation()}>
        <button className={styles.small} title="The one before (←)" aria-label="Previous view" onClick={() => player.current?.go(-1)}>◂</button>
        <button className={styles.small} title="Space" onClick={() => pause(!paused)}>{paused ? 'Go on' : 'Pause'}</button>
        <button className={styles.small} title="The next one (→)" aria-label="Next view" onClick={() => player.current?.go(1)}>▸</button>
        <button className={styles.small} title="Click the view to stop here and select what’s shown" onClick={() => player.current?.leave(null)}>Leave (Esc)</button>
      </div>
    </div>
  );
}
