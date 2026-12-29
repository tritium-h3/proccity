import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Inspector } from './editor/Inspector.js';
import { StagePanel } from './editor/StagePanel.js';
import { Toasts } from './editor/Toasts.js';
import { Toolbar, type ViewMode } from './editor/Toolbar.js';
import { useCityEditor } from './editor/useCityEditor.js';
import { createCityScene, type CityScene, type WalkPlace } from './scene/cityScene.js';
import type { PartShape } from './scene/view.js';
import { declaredIn } from './pipeline/declaredIn.js';
import { displayNames } from './naming/display.js';
import { STAGES } from './stages/index.js';
import styles from './App.module.css';

export default function App() {
  const editor = useCityEditor();
  const { doc, currentStage, selectedId, actions } = editor;
  const containerRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<CityScene | null>(null);
  const [backend, setBackend] = useState<string | null>(null);
  // Display-only height stretch, remembered in this browser (not part of the city).
  const [exaggeration, setExaggeration] = useState(() => Number(localStorage.getItem('proccity.height')) || 1);
  // Another height draws the whole city again, a few seconds: once the slider rests, not at every step.
  const [drawnAt, setDrawnAt] = useState(exaggeration);
  useEffect(() => {
    localStorage.setItem('proccity.height', String(exaggeration));
    const rest = setTimeout(() => setDrawnAt(exaggeration), 300);
    return () => clearTimeout(rest);
  }, [exaggeration]);
  const [mode, setMode] = useState<ViewMode>('fly');
  const [walking, setWalking] = useState(false);
  const [place, setPlace] = useState<WalkPlace | null>(null);
  // Names as shown (renames applied): map labels and the walking address read them.
  const renames = JSON.stringify([doc?.name, doc?.overrides.filter(o => 'name' in o.settings)]);
  const names = useMemo(() => (doc ? displayNames(doc) : undefined), [doc?.tree, renames]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { sceneRef.current?.setMode(mode); }, [mode]);
  // Walking is for a finished city: one generated through the last stage.
  // Walking is at true heights: doubled hills look wrong from eye level.
  const shownHeight = mode === 'walk' ? 1 : drawnAt;
  const walkable = doc && doc.generatedThrough >= STAGES.length - 1 ? null : `Generate the city through ${STAGES[STAGES.length - 1].title} to walk it`;
  // The city under the walker changed (regenerated, another stage shown, another city): fly.
  // The tree, not the doc: renaming the city replaces the doc but not what you're walking on.
  const tree = doc?.tree;
  const walkedOn = useRef<{ tree: unknown; stage: number } | null>(null);
  useEffect(() => {
    const prev = walkedOn.current;
    walkedOn.current = { tree, stage: currentStage };
    if (mode === 'walk' && prev && (prev.tree !== tree || prev.stage !== currentStage || walkable)) setMode('fly');
  }, [tree, currentStage, walkable, mode]);

  useEffect(() => {
    const scene = createCityScene(containerRef.current!);
    sceneRef.current = scene;
    // Registered here: an earlier effect ran before the scene existed, and the hint never changed.
    scene.onModeChange(setMode);
    scene.onWalking(setWalking);
    scene.onPlace(setPlace);
    scene.ready.then(setBackend, (err: Error) => { if (err.message !== 'disposed') setBackend('renderer failed'); });
    return () => { scene.dispose(); sceneRef.current = null; };
  }, []);

  useEffect(() => {
    sceneRef.current?.onPick(actions.pick);
  }, [actions]);

  // Drawn from the tree: a value just set is drawn once what it changes is generated.
  useEffect(() => {
    if (!doc) return;
    sceneRef.current?.setView({
      tree: doc.tree, stages: STAGES, generatedThrough: doc.generatedThrough, currentStage, selectedId,
      exaggeration: shownHeight, names, declared: declaredIn(doc, STAGES),
    });
  }, [doc?.tree, doc?.generatedThrough, currentStage, selectedId, shownHeight, names]); // eslint-disable-line react-hooks/exhaustive-deps

  const showPart = useCallback((p: PartShape | null) => { sceneRef.current?.setPart(p); }, []);

  return (
    <div className={styles.app}>
      <Toolbar editor={editor} backend={backend} exaggeration={exaggeration} onExaggeration={setExaggeration}
        mode={mode} onMode={setMode} walkable={walkable} heightLocked={mode === 'walk'} />
      <StagePanel editor={editor} />
      <div className={styles.viewWrap}>
        <div ref={containerRef} className={styles.viewport} />
        <Toasts editor={editor} />
        {mode === 'walk' && walking && place && (place.street || place.district) && (
          // Where you are, like an address: the street line first, then district and city.
          <div className={styles.place} aria-live="polite">
            <div className={styles.placeStreet}>{place.street ?? place.district}</div>
            <div className={styles.placeArea}>{[place.street ? place.district : null, place.city].filter(Boolean).join(', ')}</div>
          </div>
        )}
        {mode === 'walk' && (
          <div className={styles.hint}>
            {walking ? 'WASD to walk · Shift to run · click to look around (Esc frees the mouse) · F to fly'
              : 'Click a road to start walking there'}
          </div>
        )}
      </div>
      <Inspector editor={editor} onPart={showPart} />
    </div>
  );
}
