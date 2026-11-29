import { useEffect, useRef, useState } from 'react';
import { Inspector } from './editor/Inspector.js';
import { StagePanel } from './editor/StagePanel.js';
import { Toasts } from './editor/Toasts.js';
import { Toolbar, type ViewMode } from './editor/Toolbar.js';
import { useCityEditor } from './editor/useCityEditor.js';
import { createCityScene, type CityScene } from './scene/cityScene.js';
import { STAGES } from './stages/index.js';
import styles from './App.module.css';

export default function App() {
  const editor = useCityEditor();
  const { doc, currentStage, selectedId, actions } = editor;
  const containerRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<CityScene | null>(null);
  const [backend, setBackend] = useState<string | null>(null);
  // Display-only height stretch, remembered in this browser (not part of the city).
  const [exaggeration, setExaggeration] = useState(() => Number(localStorage.getItem('proccity.exaggeration')) || 2);
  useEffect(() => { localStorage.setItem('proccity.exaggeration', String(exaggeration)); }, [exaggeration]);
  const [mode, setMode] = useState<ViewMode>('fly');
  useEffect(() => { sceneRef.current?.setMode(mode); }, [mode]);
  useEffect(() => { sceneRef.current?.onModeChange(setMode); }, []);
  const walkable = 'Walking comes in the next step';

  useEffect(() => {
    const scene = createCityScene(containerRef.current!);
    sceneRef.current = scene;
    scene.ready.then(setBackend, (err: Error) => { if (err.message !== 'disposed') setBackend('renderer failed'); });
    return () => { scene.dispose(); sceneRef.current = null; };
  }, []);

  useEffect(() => {
    sceneRef.current?.onPick(actions.pick);
  }, [actions]);

  useEffect(() => {
    if (!doc) return;
    sceneRef.current?.setView({
      tree: doc.tree, stages: STAGES, generatedThrough: doc.generatedThrough, currentStage, selectedId, exaggeration,
    });
  }, [doc, currentStage, selectedId, exaggeration]);

  return (
    <div className={styles.app}>
      <Toolbar editor={editor} backend={backend} exaggeration={exaggeration} onExaggeration={setExaggeration}
        mode={mode} onMode={setMode} walkable={walkable} />
      <StagePanel editor={editor} />
      <div className={styles.viewWrap}>
        <div ref={containerRef} className={styles.viewport} />
        <Toasts editor={editor} />
      </div>
      <Inspector editor={editor} />
    </div>
  );
}
