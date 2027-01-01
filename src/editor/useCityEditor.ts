// All editor state and actions. Every edit goes: what's decided → history →
// regenerate from the earliest stage that changed (in the worker) → doc →
// autosave. Loading a saved city shows its stored tree and never regenerates.
// Going from stage to stage or piece to piece isn't an edit: `moves` counts those, for the browser's Back (`place.ts`).

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createCityDoc } from '../doc/create.js';
import { ancestry, findById } from '../doc/tree.js';
import type { CityDoc, Override, Point2, RegionNode } from '../doc/types.js';
import { pathLabel } from '../levels/parts.js';
import type { Declared } from '../levels/types.js';
import { CityDocError, isCurrent } from '../doc/validate.js';
import { containsPoint } from '../grammar/polygon.js';
import type { GaveUp } from '../stages/types.js';
import { kindsOf } from '../pipeline/gaveUp.js';
import { createGeneratorClient, type GeneratorClient } from '../pipeline/client.js';
import { piecesUnder, type Work } from '../pipeline/edit.js';
import { first, NOTHING, together } from '../pipeline/run.js';
import { describeChange, describeDrop, labelFor, list, pieceOf, told } from './tell.js';
import { namesChanged, newlyConflicting, onRoute } from './decisions.js';
import { STREET_KINDS } from '../stages/streets/declared.js';
import { pieceNames } from '../naming/nameOf.js';
import { cityName } from '../naming/forms.js';
import { Namer } from '../naming/namer.js';
import { namingRng, siteNaming } from '../naming/site.js';
import { STAGES } from '../stages/index.js';
import { createAutosaver, type SaveState } from '../storage/autosave.js';
import * as db from '../storage/db.js';
import { downloadCity, importCityAndSave, readFileText } from '../storage/file.js';
import { decidedOf, editStateOf, heldOf, History, madeThrough, putBack, rework, setAfter, type Decided, type Held, type EditState } from './history.js';
import { isTextEntry } from './keys.js';
import { found, placeIn, type Place } from './place.js';
import { pointIn, reselect } from './reselect.js';

export interface Toast {
  id: string; kind: 'warning' | 'error' | 'info'; message: string; undoable: boolean;
  /** history depth right after the edit that caused it; Undo only applies while it's still the latest */
  undoDepth?: number;
  /** a piece it's about: Show selects it */
  show?: string;
  /** only the newest about one thing is shown */
  about?: string;
  /** something else to do about it */
  action?: { label: string; run(): void };
}
export interface PickHit { nodeId: string; point: Point2 }

const now = () => new Date().toISOString();
const uuid = () => crypto.randomUUID();
/** How long a slider rests before what it's set to is generated, ms: a few pieces, or the whole city. */
const REST = { part: 120, whole: 350 };
/** A run shorter than this isn't worth showing as one, ms. */
const BRIEF = 250;
const NO_GAPS: GaveUp[] = [];
const NONE: ReadonlySet<string> = new Set();
const randomSeed = () => Math.floor(Math.random() * 2 ** 32);

function newDoc(): CityDoc {
  const seed = randomSeed();
  const base = createCityDoc({ name: '', seed, now: now(), id: uuid(), stages: STAGES });
  // A new city stores its stems (so changing the seed later keeps them) and takes a generated name.
  const { stems, familiarity } = siteNaming(base);
  const name = cityName(new Namer({ rng: namingRng(seed, 'city', 0), stems, familiarity }));
  return { ...base, name, site: { ...base.site, stems, familiarity }, generatedThrough: 0 };
}

/** The override (if any) on this node for this key: same stage and kind, anchor inside it. */
export function overrideOn(doc: CityDoc, node: RegionNode, key: string, piece?: string): Override | undefined {
  return doc.overrides.find(o =>
    o.stage === node.stage && o.kind === node.kind && o.piece === piece && key in o.settings && containsPoint(node.geometry.footprint, o.anchor));
}

/** Whether two points on a piece are one place to declare something: a district's cells are places of their own. */
export function samePlace(node: RegionNode, a: Point2, b: Point2): boolean {
  const at = (p: Point2) => node.data?.cells?.findIndex(c => containsPoint(c.footprint, p)) ?? 0;
  return at(a) === at(b);
}

/** The rename on a region: for a street, the newest on any of its pieces (a
 *  rename names the whole street). */
export function renameFor(doc: CityDoc, node: RegionNode): Override | undefined {
  return STREET_KINDS.has(node.kind) ? onRoute(doc, node, 'name') : overrideOn(doc, node, 'name');
}

export function useCityEditor(/** to make blocks with */ workers: number) {
  const workersRef = useRef(workers);
  useEffect(() => { workersRef.current = workers; }, [workers]);
  const [doc, setDocState] = useState<CityDoc | null>(null);
  const [cities, setCities] = useState<db.CityIndexEntry[]>([]);
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const [generating, setGenerating] = useState<{ stageIndex: number; /** of its blocks made, 0 to 1 */ share?: number } | null>(null);
  /** the names of values set that the city doesn't show yet */
  const [waiting, setWaiting] = useState<ReadonlySet<string>>(NONE);
  /** what couldn't be made of what it was handed, since the city was opened: it isn't kept in it */
  const [gaveUp, setGaveUp] = useState<{ city: string; list: GaveUp[] }>({ city: '', list: [] });
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [currentStage, setStageState] = useState(0);
  const stageRef = useRef(0);
  const setCurrentStage = useCallback((i: number) => { stageRef.current = i; setStageState(i); }, []);
  /** how often the user has gone to another stage, piece or city */
  const [moves, setMoves] = useState(0);
  const moved = useCallback(() => setMoves(n => n + 1), []);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  /** the piece inside the selected building or street that's open: a path (`levels/parts.ts`) */
  const [part, setPart] = useState<string | null>(null);
  /** how often something was selected to be looked at: the camera goes to it (`App`) */
  const [looks, setLooks] = useState(0);
  const look = useCallback(() => setLooks(n => n + 1), []);
  const [undoState, setUndoState] = useState({ canUndo: false, canRedo: false, depth: 0 });

  const docRef = useRef<CityDoc | null>(null);
  const historyRef = useRef<History | null>(null);
  const clientRef = useRef<GeneratorClient | null>(null);
  const lastPickRef = useRef<Point2 | null>(null);
  /** where the selection was clicked, for showing the cell of a district it's in */
  const [pickedAt, setPickedAt] = useState<Point2 | null>(null);
  const selectedRef = useRef<string | null>(null), partRef = useRef<string | null>(null);
  /** What superseded or failed requests were meant to rebuild but never applied. */
  const pendingRef = useRef<Work | null>(null);
  /** Counts edits: a result is applied only while its edit is still the latest. */
  const editRef = useRef(0);
  /** Bumped whenever a city is opened (or deleted); results from an older session are discarded. */
  const sessionRef = useRef(0);
  const inflightRef = useRef<Promise<unknown> | null>(null);
  const autosaver = useMemo(() => createAutosaver(db.saveCity), []);

  const select = useCallback((id: string | null, part: string | null = null) => {
    selectedRef.current = id; partRef.current = id && part;
    setSelectedId(id);
    setPart(partRef.current);
  }, []);

  const syncHistory = useCallback(() => {
    const h = historyRef.current;
    setUndoState({ canUndo: h?.canUndo ?? false, canRedo: h?.canRedo ?? false, depth: h?.depth ?? 0 });
  }, []);

  const setDoc = useCallback((d: CityDoc | null) => {
    docRef.current = d;
    setDocState(d);
  }, []);

  const toast = useCallback((t: Omit<Toast, 'id'>) => {
    const id = uuid();
    setToasts(ts => [...ts.filter(x => !t.about || x.about !== t.about), { ...t, id }]);
    if (t.kind === 'info') setTimeout(() => setToasts(ts => ts.filter(x => x.id !== id)), 4000);
  }, []);

  const refreshCities = useCallback(() => {
    db.listCities().then(setCities, () => setCities([]));
  }, []);

  useEffect(() => {
    const client = createGeneratorClient(() => workersRef.current);
    clientRef.current = client;
    const unsub = autosaver.subscribe(s => {
      setSaveState(s);
      if (s === 'saved') refreshCities();
    });
    // Don't lose a debounced save when the tab is hidden or closed.
    const flushNow = () => { void autosaver.flush(); };
    const onVisibility = () => { if (document.visibilityState === 'hidden') flushNow(); };
    window.addEventListener('pagehide', flushNow);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      unsub();
      window.removeEventListener('pagehide', flushNow);
      document.removeEventListener('visibilitychange', onVisibility);
      client.dispose();
      flushNow();
    };
  }, [autosaver, refreshCities]);

  /** Apply an edit state to the current doc and regenerate what changed. */
  const regenerate = useCallback(async (prev: EditState, next: EditState, dragging: boolean) => {
    const base = docRef.current;
    if (!base) return;
    const session = sessionRef.current, latestEdit = ++editRef.current;
    const updated: CityDoc = { ...base, ...structuredClone(next), modifiedAt: now() };
    // The tree only reflects applied results: if an earlier request was superseded (or
    // failed), its stages were never rebuilt, so regenerate from the earliest of them.
    const mine = rework(prev, next, STAGES), pending = pendingRef.current;
    if (!mine && !pending) {
      setDoc(updated);
      autosaver.schedule(updated);
      return;
    }
    // Only the pieces the edits reach are made again, where they reach nothing else.
    const more = mine ? mine.overrides && piecesUnder(base.tree, mine.overrides) : [];
    const pieces = (!pending || pending.pieces) && more ? [...new Set([...(pending?.pieces ?? []), ...more])] : null;
    const work: Work = { run: together(pending?.run ?? NOTHING, mine?.run ?? NOTHING), pieces }, few = pieces !== null && work.run.site === null;
    pendingRef.current = work;
    setDoc(updated);
    setWaiting(was => new Set([...was, ...namesChanged(prev, next)]));
    const overtaken = () => session !== sessionRef.current || latestEdit !== editRef.current; // another city, or a newer edit
    if (dragging) {
      await new Promise(r => setTimeout(r, few ? REST.part : REST.whole));
      if (overtaken()) return;
    }
    let stageAt = first(work.run)!;
    const brief = few ? setTimeout(() => setGenerating({ stageIndex: stageAt }), BRIEF) : undefined;
    const outcome = await clientRef.current!.run(updated, work, few, (stageIndex, share) => { stageAt = stageIndex; if (!few) setGenerating({ stageIndex, share }); });
    clearTimeout(brief);
    if (outcome.status === 'superseded' || overtaken()) return;
    setGenerating(null);
    if (outcome.status === 'error') {
      // pending stays set, so the next edit rebuilds the stages this one failed to.
      toast({ kind: 'error', message: `Generation failed: ${outcome.message}`, undoable: false });
      return;
    }
    pendingRef.current = null;
    const { result } = outcome;
    const latest = docRef.current;
    if (!latest) return;
    const done: CityDoc = { ...latest, tree: result.tree, overrides: result.overrides, parameters: result.parameters };
    if (selectedRef.current) select(reselect(latest.tree, done.tree, selectedRef.current, lastPickRef.current), partRef.current);
    setDoc(done);
    setWaiting(NONE);
    // (what gave up before still has, where nothing was made again)
    setGaveUp(was => { const told = new Set(result.gaveUp.map(g => g.piece)), of = was.city === done.id ? was.list : []; return { city: done.id, list: [...of.filter(g => { const now = findById(done.tree, g.piece); return now && !told.has(g.piece) && now === findById(latest.tree, g.piece); }), ...result.gaveUp] }; });
    autosaver.schedule(done);
    if (result.partitionProblems.length && import.meta.env.DEV) {
      console.warn('[proccity] partition problems:', result.partitionProblems);
    }
    if (result.gaveUp.length) {
      console.groupCollapsed(`[proccity] ${result.gaveUp.length} pieces couldn't be made of what they were handed`);
      console.table(kindsOf(result.gaveUp));
      console.log(result.gaveUp);
      console.groupEnd();
    }
    if (result.dropped.length) {
      const names = pieceNames(done);
      // Show leads to where the value was declared, whose inspector lists the places it doesn't hold
      const on = result.dropped.find(d => d.reason === 'not-held')?.override, show = on && (on.kind === 'city' ? done.tree.id : pieceOf(done.tree, on)?.id);
      toast({ kind: 'warning', message: result.dropped.map(d => describeDrop(d, done, names)).join('\n'), undoable: true, undoDepth: historyRef.current?.depth, ...(show ? { show } : {}) });
    }
  }, [autosaver, select, setDoc, toast]);
  const commit = useCallback((prev: EditState, next: EditState, dragging = false) => {
    const run = regenerate(prev, next, dragging);
    inflightRef.current = run;
    return run;
  }, [regenerate]);

  /** Makes the city what's now decided, as far as it's to be made. */
  const decide = useCallback((d: CityDoc, next: Decided, dragging = false) => {
    const prev = editStateOf(d);
    void commit(prev, { ...next, generatedThrough: madeThrough(prev, next, stageRef.current, STAGES) }, dragging);
  }, [commit]);

  const edit = useCallback((change: (s: Decided) => void, coalesceKey?: string) => {
    const d = docRef.current;
    const h = historyRef.current;
    if (!d || !h) return;
    const next = decidedOf(d);
    change(next);
    h.push(next, coalesceKey);
    syncHistory();
    decide(d, next, coalesceKey !== undefined);
  }, [decide, syncHistory]);

  /** Selects a piece of the city as it stands, as if clicked at `at` or its middle. `part`: and one inside it. */
  const choose = useCallback((id: string | null, at?: Point2, part?: string | null) => {
    const node = id ? docRef.current && findById(docRef.current.tree, id) : null;
    select(node ? node.id : null, part);
    lastPickRef.current = node ? at ?? pointIn(node) : null;
    setPickedAt(lastPickRef.current);
  }, [select]);

  /** Shows a stage, made first if it isn't yet: with those before it, and whatever users set on them. */
  const show = useCallback((i: number) => {
    setCurrentStage(i);
    const d = docRef.current;
    if (d && i > d.generatedThrough) void commit(editStateOf(d), { ...editStateOf(d), generatedThrough: i });
  }, [commit, setCurrentStage]);

  const openDoc = useCallback((d: CityDoc, regenerate: boolean, at?: Place) => {
    sessionRef.current += 1;
    pendingRef.current = null;
    setGenerating(null);
    setWaiting(NONE);
    setToasts(ts => ts.filter(t => !t.undoable)); // their Undo belongs to the previous city
    historyRef.current = new History(decidedOf(d));
    syncHistory();
    select(null);
    lastPickRef.current = null;
    setPickedAt(null);
    moved();
    setCurrentStage(Math.max(d.generatedThrough, 0));
    db.setLastCityId(d.id);
    if (regenerate) {
      // Show the bare site immediately, then generate through generatedThrough.
      setDoc(d);
      const empty: EditState = { ...editStateOf(d), generatedThrough: -1 };
      void commit(empty, editStateOf(d));
    } else {
      setDoc(d);
      if (at) {
        show(at.stage);
        const id = found(d.tree, at);
        choose(id, at.at?.point, id === at.at?.id ? at.at?.part : null);
      }
    }
  }, [choose, commit, moved, select, setCurrentStage, setDoc, show, syncHistory]);

  /** Opens a city saved in this browser, unless it was saved in a format since changed (nothing is
   *  migrated): it's left where it is, and the user told. */
  const openSaved = useCallback((d: CityDoc, at?: Place): boolean => {
    if (!isCurrent(d, STAGES)) {
      toast({ kind: 'warning', message: `“${d.name}” was saved by an older version and can’t be opened any more. You can delete it from the list of cities.`, undoable: false });
      return false;
    }
    openDoc(d, false, at);
    return true;
  }, [openDoc, toast]);

  // Start-up: the address's city, else the last one, else the newest, else a new one. Stored trees are shown as-is.
  useEffect(() => {
    const at = placeIn(window.location.hash);
    let canceled = false;
    (async () => {
      let list: db.CityIndexEntry[] = [];
      try { list = await db.listCities(); } catch { setSaveState('error'); }
      if (canceled) return;
      setCities(list);
      let d: CityDoc | undefined;
      for (const id of [at?.city, db.getLastCityId(), list[0]?.id]) if (!d && id) try { d = await db.loadCity(id); } catch { d = undefined; }
      if (canceled) return;
      if (!d || !openSaved(d, at?.city === d.id ? at : undefined)) {
        const fresh = newDoc();
        openDoc(fresh, true);
      }
    })();
    return () => { canceled = true; };
  }, [openDoc, openSaved]);

  /** Let an in-flight generation land and its save go out before leaving this city. */
  const settle = useCallback(async () => {
    await inflightRef.current?.catch(() => undefined);
    await autosaver.flush();
  }, [autosaver]);

  /** Takes back the last change, or makes it again, and says which, selecting the piece it was on if this stage shows it. */
  const back = useCallback((way: 'undo' | 'redo') => {
    const d = docRef.current, to = historyRef.current?.[way]();
    syncHistory();
    if (!d || !to) return;
    const was = way === 'undo' ? to : decidedOf(d), change = describeChange(was, way === 'undo' ? decidedOf(d) : to, d);
    toast({ kind: 'info', undoable: false, about: 'undo', message: `${way === 'undo' ? 'Undid' : 'Redid'}: ${change.text}` });
    if (change.on && STAGES.findIndex(s => s.id === change.on!.stage) <= stageRef.current && change.on.id !== selectedRef.current) { moved(); choose(change.on.id, change.on.at); look(); }
    decide(d, to);
  }, [choose, decide, look, moved, syncHistory, toast]);

  const actionsRef = useRef<{ openCity(id: string, at?: Place): Promise<void> } | null>(null);
  const actions = useMemo(() => ({
    async newCity() {
      await settle();
      openDoc(newDoc(), true);
    },
    async openCity(id: string, at?: Place) {
      if (id === docRef.current?.id) return;
      await settle();
      const d = await db.loadCity(id).catch(() => undefined);
      if (!d) toast({ kind: 'error', message: 'Could not open that city.', undoable: false });
      else openSaved(d, at);
    },
    /** To a place in the browser's history. */
    goTo(at: Place) {
      const d = docRef.current;
      if (!d) return;
      if (at.city !== d.id) { void actionsRef.current!.openCity(at.city, at); return; }
      if (at.stage !== stageRef.current) show(at.stage);
      const id = found(d.tree, at);
      const part = id && id === at.at?.id ? at.at.part ?? null : null;
      if (id !== selectedRef.current || part !== partRef.current) choose(id, at.at?.point, part);
    },
    renameCity(name: string) {
      const d = docRef.current;
      if (!d || !name.trim()) return;
      const renamed = { ...d, name: name.trim(), modifiedAt: now() };
      setDoc(renamed);
      autosaver.schedule(renamed);
    },
    async deleteCity(id: string) {
      if (id === docRef.current?.id) {
        // A pending autosave or in-flight result would write the city straight back.
        sessionRef.current += 1;
        autosaver.cancel();
        await autosaver.flush(); // one already being written
      }
      try {
        await db.deleteCity(id);
      } catch {
        toast({ kind: 'error', message: 'Could not delete that city.', undoable: false });
        return;
      }
      const list = await db.listCities().catch(() => []);
      setCities(list);
      if (id === docRef.current?.id) {
        const next = list[0] && await db.loadCity(list[0].id).catch(() => undefined);
        if (!next || !openSaved(next)) openDoc(newDoc(), true);
      }
    },
    async importFile(file: File) {
      try {
        await settle();
        const text = await readFileText(file);
        const d = await importCityAndSave(text, { stages: STAGES, save: db.saveCity, newId: uuid(), now: now() });
        refreshCities();
        openDoc(d, false);
        toast({ kind: 'info', message: `Opened "${d.name}" from file.`, undoable: false });
      } catch (err) {
        const message = err instanceof CityDocError ? err.message : `Could not open that file: ${err instanceof Error ? err.message : err}`;
        toast({ kind: 'error', message, undoable: false });
      }
    },
    download() {
      if (docRef.current) void downloadCity(docRef.current);
    },
    setSite(patch: Partial<{ size: number; seed: number; stems: string[]; familiarity: number }>, coalesceKey?: string) {
      edit(s => {
        if (patch.size !== undefined) s.site.size = patch.size;
        if (patch.seed !== undefined) s.seed = patch.seed;
        if (patch.stems !== undefined) s.site.stems = patch.stems;
        if (patch.familiarity !== undefined) s.site.familiarity = patch.familiarity;
      }, coalesceKey);
    },
    reroll(stageIndex: number) {
      const id = STAGES[stageIndex].id;
      edit(s => { s.stages.find(st => st.id === id)!.seedOffset += 1; });
    },
    /** Takes away what users set on the pieces of later stages. */
    clearAfter(stageIndex: number) {
      edit(s => { const gone = new Set(setAfter(s, stageIndex, STAGES)); s.overrides = s.overrides.filter(o => !gone.has(o)); });
    },
    /** To another stage, on or back (−1: the site). What's selected stays so, or, going back, what holds it at that stage. */
    goToStage(i: number) {
      const d = docRef.current;
      if (!d || i < -1 || i >= STAGES.length || i === stageRef.current) return;
      moved();
      const was = selectedRef.current, picked = lastPickRef.current;
      if (was) {
        const way = ancestry(d.tree, was), on = way.findLast(n => n.kind !== 'site' && STAGES.findIndex(s => s.id === n.stage) <= i);
        if (way.at(-1)?.kind !== 'site' && on?.id !== was) { choose(on?.id ?? null, picked ?? undefined); if (on) look(); }
      }
      show(i);
    },
    /** A click in the view: on a piece, or (the sky) on none, which is the whole city. */
    pick(hit: PickHit | null) {
      const d = docRef.current, id = hit?.nodeId ?? d?.tree.id;
      if (!id) return;
      if (id !== selectedRef.current || partRef.current) moved();
      if (hit) { select(id); lastPickRef.current = hit.point; setPickedAt(hit.point); } else choose(id);
      look();
    },
    /** where the selection was clicked */
    picked: () => lastPickRef.current,
    /** `part`: a piece inside it */
    selectNode(id: string, part: string | null = null) {
      const same = id === selectedRef.current;
      if (!same || part !== partRef.current) moved();
      choose(id, same ? lastPickRef.current ?? undefined : undefined, part);
      look();
    },
    /** To what holds the selection: from a window to its wall, and in the end the whole city. */
    goUp() {
      const d = docRef.current, id = selectedRef.current, part = partRef.current;
      if (!d || !id) return;
      const up = ancestry(d.tree, id).at(-2);
      if (!part && !up) return;
      moved();
      if (part) choose(id, lastPickRef.current ?? undefined, part.includes('/') ? part.slice(0, part.lastIndexOf('/')) : null);
      else choose(up!.id, lastPickRef.current ?? undefined);
      look();
    },
    /** Declares a decision on a piece, or (undefined) makes it undeclared there again. On the site it's a
     *  parameter: it holds for the whole city. The user's own values further down that this newly goes
     *  against are cleared in the same step, with an offer to keep them. `piece`: one inside the building.
     *  `instead`: where the user's own is taken away in the same step (it moves here from there). */
    declare(nodeId: string, name: string, value: Declared | undefined, coalesceKey?: string, piece?: string, instead?: { nodeId: string; piece?: string }) {
      const d = docRef.current;
      const node = d && findById(d.tree, nodeId);
      if (!d || !node) return;
      const set = (n: RegionNode, p?: string) => (n.kind === 'site' ? undefined : STREET_KINDS.has(n.kind) ? onRoute(d, n, name, p) : overrideOn(d, n, name, p));
      const site = node.kind === 'site', existing = set(node, piece), was = instead && findById(d.tree, instead.nodeId), moved = was && set(was, instead.piece);
      const cleared = value === undefined ? [] : newlyConflicting(d, node, name, value, piece).filter(o => o.id !== moved?.id);
      const anchor = lastPickRef.current && containsPoint(node.geometry.footprint, lastPickRef.current) ? lastPickRef.current : pointIn(node);
      const strip = (list: Override[], ids: Set<string>) => list.flatMap(o => {
        if (!ids.has(o.id)) return [o];
        const { [name]: _, ...settings } = o.settings;
        return Object.keys(settings).length ? [{ ...o, settings }] : [];
      });
      edit(s => {
        s.overrides = strip(s.overrides, new Set([...cleared, ...(moved ? [moved] : [])].map(o => o.id)));
        if (site) { if (value === undefined) delete s.parameters[name]; else s.parameters[name] = value; }
        else if (value === undefined) { if (existing) s.overrides = strip(s.overrides, new Set([existing.id])); }
        else if (existing && (name !== 'district.type' || samePlace(node, existing.anchor, anchor))) { const o = s.overrides.find(x => x.id === existing.id)!; o.settings = { ...o.settings, [name]: value }; o.createdAt = now(); }
        else s.overrides.push({ id: uuid(), stage: node.stage, kind: node.kind, anchor, ...(piece ? { piece } : {}), settings: { [name]: value }, createdAt: now() });
      }, coalesceKey);
      if (cleared.length) {
        const names = pieceNames(d), places = cleared.map(o => { const at = pieceOf(d.tree, o); return at ? names.of(at.id) + (o.piece ? ` › ${pathLabel(o.piece)}` : '') : `a ${o.kind}`; });
        const one = cleared.length === 1;
        toast({
          kind: 'warning', undoable: false,
          message: `Cleared ${labelFor(name)} on ${places.length > 3 ? `${places.length} places` : list(places, 'and')}: ${one ? 'it goes' : 'they go'} against “${told(name, value!)}” on ${site ? 'the whole city' : names.of(node.id)}${piece ? ` › ${pathLabel(piece)}` : ''}.`,
          action: { label: one ? 'Keep it' : 'Keep them', run: () => edit(s => {
            for (const o of cleared) {
              const had = s.overrides.find(x => x.id === o.id);
              if (had) had.settings = { ...had.settings, [name]: o.settings[name] };
              else s.overrides.push({ ...o, settings: { [name]: o.settings[name] } });
            }
          }) },
        });
      }
    },
    /** Everything declared for a name, to put back with `declareOnly`. */
    heldNow: (name: string): Held | null => (docRef.current ? heldOf(docRef.current, name) : null),
    /** Takes a change made for a whole block (or whatever holds the piece) back to one piece: the rest is put
     *  back as it was held before, and the piece keeps the value. */
    declareOnly(nodeId: string, name: string, value: Declared, was: Held, piece?: string) {
      const d = docRef.current, node = d && findById(d.tree, nodeId);
      if (!d || !node) return;
      const anchor = lastPickRef.current && containsPoint(node.geometry.footprint, lastPickRef.current) ? lastPickRef.current : pointIn(node);
      edit(s => {
        putBack(s, name, was);
        const then = { ...d, overrides: s.overrides }, own = STREET_KINDS.has(node.kind) ? onRoute(then, node, name, piece) : overrideOn(then, node, name, piece);
        if (own) own.settings = { ...own.settings, [name]: value };
        else s.overrides.push({ id: uuid(), stage: node.stage, kind: node.kind, anchor, ...(piece ? { piece } : {}), settings: { [name]: value }, createdAt: now() });
      });
    },
    /** Rename a region (a road: its whole route); empty clears the rename. */
    setName(nodeId: string, value: string) {
      const d = docRef.current;
      const node = d && findById(d.tree, nodeId);
      if (!d || !node) return;
      const existing = renameFor(d, node);
      if (!value) { if (existing) edit(s => { s.overrides = s.overrides.filter(o => o.id !== existing.id); }); return; }
      if (existing) { edit(s => { const o = s.overrides.find(x => x.id === existing.id)!; o.settings = { ...o.settings, name: value }; }); return; }
      const anchor = lastPickRef.current && containsPoint(node.geometry.footprint, lastPickRef.current) ? lastPickRef.current : pointIn(node);
      edit(s => { s.overrides.push({ id: uuid(), stage: node.stage, kind: node.kind, anchor, settings: { name: value }, createdAt: now() }); });
    },
    undo() { back('undo'); },
    redo() { back('redo'); },
    dismissToast(id: string) {
      setToasts(ts => ts.filter(t => t.id !== id));
    },
  }), [autosaver, back, choose, edit, look, moved, openDoc, openSaved, refreshCities, select, setDoc, settle, show, toast]);
  useEffect(() => { actionsRef.current = actions; }, [actions]);

  // Ctrl/Cmd+Z, Shift+Ctrl/Cmd+Z for changes, [ and ] for stages — not while typing in a field.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.key === '[' || e.key === ']') && !e.ctrlKey && !e.metaKey && !e.altKey && !isTextEntry(e.target as HTMLInputElement | null)) {
        e.preventDefault();
        actions.goToStage(stageRef.current + (e.key === ']' ? 1 : -1));
        return;
      }
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'z') return;
      if (isTextEntry(e.target as HTMLInputElement | null)) return;
      e.preventDefault();
      if (e.shiftKey) actions.redo(); else actions.undo();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [actions]);

  return {
    doc, cities, saveState, generating, waiting, gaveUp: gaveUp.city === doc?.id ? gaveUp.list : NO_GAPS, toasts, currentStage, selectedId, part, pickedAt, moves, looks,
    canUndo: undoState.canUndo,
    canRedo: undoState.canRedo,
    historyDepth: undoState.depth,
    actions,
  };
}

export type CityEditor = ReturnType<typeof useCityEditor>;
