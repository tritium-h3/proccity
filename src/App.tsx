import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { HoverName } from './editor/HoverName.js';
import { Inspector, type Spot } from './editor/Inspector.js';
import { isTextEntry } from './editor/keys.js';
import { SettingsDialog } from './editor/SettingsDialog.js';
import { Toasts } from './editor/Toasts.js';
import { Tour } from './editor/Tour.js';
import { Tree } from './editor/Tree.js';
import { Toolbar } from './editor/Toolbar.js';
import { useInside } from './editor/useInside.js';
import { usePlace } from './editor/usePlace.js';
import { useCityEditor } from './editor/useCityEditor.js';
import { createCityScene, type CityScene, type WalkPlace } from './scene/cityScene.js';
import type { ViewMode } from './scene/controls/point.js';
import type { PartShape } from './scene/view.js';
import { declaredIn } from './pipeline/declaredIn.js';
import { displayNames } from './naming/display.js';
import { loadSettings, saveSettings, type Settings } from './storage/settings.js';
import type { On } from './tour/finders.js';
import { STAGES } from './stages/index.js';
import styles from './App.module.css';

export default function App() {
  const [settings, setSettings] = useState(loadSettings), [settling, setSettling] = useState(false);
  const editor = useCityEditor(settings.workers);
  const { doc, currentStage, selectedId, part, pickedAt, looks, actions } = editor;
  const containerRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<CityScene | null>(null);
  const [backend, setBackend] = useState<string | null>(null);
  const [mode, setMode] = useState<ViewMode>('fly');
  const [walking, setWalking] = useState(false);
  const [place, setPlace] = useState<WalkPlace | null>(null);
  // Names as shown (renames applied): map labels and the walking address read them.
  const renames = JSON.stringify([doc?.name, doc?.overrides.filter(o => 'name' in o.settings)]);
  const names = useMemo(() => (doc ? displayNames(doc) : undefined), [doc?.tree, renames]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { sceneRef.current?.setMode(mode); }, [mode]);
  // Walking is for a finished city: one generated through the last stage.
  const walkable = doc && doc.generatedThrough >= STAGES.length - 1 ? null : `Go on to ${STAGES[STAGES.length - 1].title} to walk the city`;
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

  useEffect(() => { sceneRef.current?.setSettings(settings); }, [settings]);
  const change = (s: Settings) => { setSettings(s); saveSettings(s); };

  useEffect(() => {
    sceneRef.current?.onPick(actions.pick);
  }, [actions]);

  // Drawn from the tree: a value just set is drawn once what it changes is generated.
  useEffect(() => {
    if (!doc) return;
    sceneRef.current?.setView({
      tree: doc.tree, stages: STAGES, generatedThrough: doc.generatedThrough, currentStage, selectedId,
      names, declared: declaredIn(doc, STAGES),
    });
  }, [doc?.tree, doc?.generatedThrough, currentStage, selectedId, names]); // eslint-disable-line react-hooks/exhaustive-deps

  // The camera turns about what's selected, and goes to it when it's been selected to be looked at (not when an edit or a
  // new stage draws it anew, nor when the tour stopped there). A piece inside a building waits for its shape, worked out a moment later.
  const [spot, setSpot] = useState<Spot | null>(null), looked = useRef(0), stays = useRef(false);
  const root = doc?.tree.id;
  useEffect(() => {
    const scene = sceneRef.current, inside = part && spot?.id === selectedId && spot?.part === part ? spot : null;
    if (!scene || !selectedId || (part && !inside)) return;
    const at = inside ? { part: inside.shape } : selectedId === root ? null : { id: selectedId, picked: pickedAt };
    scene.aim(at);
    if (looked.current !== looks) { looked.current = looks; if (settings.frame && !stays.current) scene.frame(at); stays.current = false; }
  }, [doc?.tree, root, currentStage, selectedId, part, pickedAt, spot, looks, settings.frame]);
  useEffect(() => { if (!selectedId) sceneRef.current?.aim(null); }, [selectedId]);

  // Esc goes up to what holds the selection. (Walking, it frees the mouse.)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || mode === 'walk' || isTextEntry(e.target as HTMLInputElement | null)) return;
      actions.goUp();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [actions, mode]);

  // (after the view is drawn: a new city's first view places the camera itself)
  usePlace(editor, sceneRef);

  // The tour has the window to itself. Going anywhere else ends it.
  const where = [root, currentStage, selectedId, part].join('|'), [tour, setTour] = useState<{ tree: unknown; where: string } | null>(null);
  const touring = !!tour && tour.tree === tree && tour.where === where;
  const leaveTour = (to: On | null) => {
    setTour(null);
    stays.current = !!to;
    if (to?.picked && !to.part) actions.pick({ nodeId: to.id, point: to.picked }); else if (to) actions.selectNode(to.id, to.part);
  };

  const inside = useInside(doc, selectedId);
  // What's outlined inside a building or street: what the cursor is on in the tree, else what's open.
  const openPart = useRef<PartShape | null>(null);
  const showPart = useCallback((p: PartShape | null) => { openPart.current = p; sceneRef.current?.setPart(p); }, []);
  const hoverPart = useCallback((p: PartShape | null) => { sceneRef.current?.setPart(p ?? openPart.current); }, []);
  const hoverPiece = useCallback((id: string | null) => { sceneRef.current?.hover(id); }, []);

  return (
    <div className={`${styles.app} ${touring ? styles.touring : ''}`}>
      <Toolbar editor={editor} onSettings={() => setSettling(true)} onTour={() => setTour({ tree, where })} mode={mode} onMode={setMode} walkable={walkable} />
      <Tree editor={editor} inside={inside} names={names} onPart={hoverPart} onPiece={hoverPiece} />
      <div className={styles.viewWrap}>
        <div ref={containerRef} className={styles.viewport} />
        <HoverName scene={sceneRef} doc={doc} names={names} />
        <Toasts editor={editor} />
        {touring && doc && <Tour scene={sceneRef} doc={doc} settings={settings} onLeave={leaveTour} />}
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
      <Inspector editor={editor} inside={inside} onPart={showPart} onSpot={setSpot} />
      {settling && <SettingsDialog editor={editor} settings={settings} onChange={change} backend={backend} onClose={() => setSettling(false)} />}
    </div>
  );
}
