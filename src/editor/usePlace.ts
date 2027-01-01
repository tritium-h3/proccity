// Keeps the address at where you are, and goes where it says (`place.ts`). Going to another stage, piece or city is a step for
// the browser's Back, and so is the camera coming to rest somewhere else, where the user took it; what moves without the user
// (a piece renumbered by an edit, the camera nudged) updates the step it's in.

import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { findById } from '../doc/tree.js';
import { pathLabel } from '../levels/parts.js';
import { pieceNames } from '../naming/nameOf.js';
import type { ViewPoint } from '../scene/controls/point.js';
import type { CityScene } from '../scene/cityScene.js';
import { STAGES } from '../stages/index.js';
import { addressOf, elsewhere, placeIn, type Place } from './place.js';
import { pointIn } from './reselect.js';
import type { CityEditor } from './useCityEditor.js';

export function usePlace(editor: CityEditor, scene: RefObject<CityScene | null>): void {
  const { doc, currentStage, selectedId, part, pickedAt, moves, actions } = editor;
  /** the place being gone to, until its camera is set */
  const [first] = useState(() => placeIn(window.location.hash)), going = useRef<Place | null>(first), [asked, setAsked] = useState(0);
  /** where the step the browser is in was taken */
  const camera = useRef<ViewPoint | undefined>(first?.camera), steps = useRef(moves), shown = useRef<string | undefined>(undefined);
  const node = useMemo(() => (doc && selectedId ? findById(doc.tree, selectedId) : undefined), [doc?.tree, selectedId]); // eslint-disable-line react-hooks/exhaustive-deps
  const title = useMemo(() => (doc ? [node && node.kind !== 'site' ? [pieceNames(doc).of(node.id), ...(part ? [pathLabel(part)] : [])].join(' › ') : null, STAGES[currentStage]?.title ?? 'Site', doc.name].filter(Boolean).join(' · ') : 'proccity'), [node, part, currentStage, doc?.name]); // eslint-disable-line react-hooks/exhaustive-deps
  const point = node && (pickedAt ?? pointIn(node));
  const write = (step: boolean) => {
    if (!doc) return;
    const now = scene.current?.camera()?.point, at = addressOf({ city: doc.id, stage: currentStage, ...(node && point ? { at: { id: node.id, point, ...(part ? { part } : {}) } } : {}), ...(now ? { camera: now } : {}) });
    camera.current = now;
    if (at === window.location.hash) return;
    if (step) window.history.pushState(null, '', at); else window.history.replaceState(null, '', at);
  };

  useEffect(() => {
    const go = () => {
      const to = placeIn(window.location.hash);
      if (!to) return;
      going.current = to;
      actions.goTo(to);
      setAsked(n => n + 1);
    };
    window.addEventListener('popstate', go);
    return () => window.removeEventListener('popstate', go);
  }, [actions]);

  // The stage, the piece or the city changed: by the address, by the user, or by an edit.
  useEffect(() => {
    if (!doc) return;
    const to = going.current, arriving = to?.city === doc.id;
    const went = steps.current !== moves;
    if (to && !arriving && !went) return; // that city is still being opened
    if (arriving) {
      if (to.camera && (to.camera.mode !== 'walk' || doc.generatedThrough >= STAGES.length - 1)) scene.current?.lookFrom(to.camera, shown.current === doc.id);
    }
    shown.current = doc.id;
    going.current = null;
    steps.current = moves;
    write(went && !to && window.location.hash !== '');
  }, [doc?.id, currentStage, selectedId, part, moves, asked]); // eslint-disable-line react-hooks/exhaustive-deps

  // (the title goes with the step, so it's set after: the browser's list of steps shows it)
  useEffect(() => { document.title = title; }, [title]);

  useEffect(() => {
    scene.current?.onRest(led => {
      const now = scene.current?.camera();
      if (now && !going.current) write(!led && elsewhere(camera.current, now.point, now.span));
    });
  });
}
