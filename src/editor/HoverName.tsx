// The name of the piece under the cursor, beside it. On its own, so moving the mouse draws nothing else again.

import { useEffect, useMemo, useState, type RefObject } from 'react';
import type { CityDoc } from '../doc/types.js';
import type { DisplayNames } from '../naming/display.js';
import { pieceNames } from '../naming/nameOf.js';
import type { CityScene } from '../scene/cityScene.js';
import styles from '../App.module.css';

export function HoverName({ scene, doc, names }: { scene: RefObject<CityScene | null>; doc: CityDoc | null; names: DisplayNames | undefined }) {
  const [at, setAt] = useState<{ id: string; x: number; y: number; width: number } | null>(null);
  // (there's no scene yet the first time; there is once a city opens)
  const open = !!doc;
  useEffect(() => { if (open) scene.current?.onHover(setAt); }, [scene, open]);
  const all = useMemo(() => (doc ? pieceNames(doc, names) : null), [doc?.tree, names]); // eslint-disable-line react-hooks/exhaustive-deps
  const name = useMemo(() => (at && all && at.id !== doc?.tree.id ? all.of(at.id) : null), [all, at?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!at || !name) return null;
  // (on the cursor's other side near the right edge)
  const left = at.x > at.width - 260;
  return <div className={styles.hover} style={{ transform: `translate(${at.x + (left ? -12 : 14)}px, ${at.y + 16}px)${left ? ' translateX(-100%)' : ''}` }}>{name}</div>;
}
