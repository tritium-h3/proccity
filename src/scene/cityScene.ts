// Owns the renderer, cameras, lights and controls. React mounts it into a container and pushes
// ViewStates in; everything Three.js lives here. Two views so far, each with its own camera and
// controls: map (orthographic, straight down) and fly (a free perspective camera). They replaced
// an orbit camera whose zoom stalled near its invisible pivot and whose reach depended on where
// panning had left that pivot (floating over valleys, buried under hills).

import * as THREE from 'three/webgpu';
import { soften } from './softShadow.js';
import { addLights, SKY, TONE_MAPPING } from './look.js';
import { changedPieces } from '../doc/tree.js';
import type { Point2, RegionNode } from '../doc/types.js';
import { Cascade } from './cascade/cascade.js';
import { sharpWindow, type SharpView } from './cascade/sharp.js';
import { FlyControls } from './controls/fly.js';
import type { Focus } from './cascade/cascade.js';
import { placesOf, Show, type Path, type Showing } from './show.js';
import type { Ahead } from './renderers/index.js';
import { rayGround, type GroundAt, type Vec3 } from './controls/maths.js';
import { MapControls } from './controls/map.js';
import { headingAlong, WalkControls } from './controls/walk.js';
import { RoadNetwork, roadFootprints } from './walk/network.js';
import { locator, type WalkPlace } from './walk/locate.js';
import { LabelOverlay } from './labels/overlay.js';
import { labelSources, type LabelSources } from './labels/sources.js';
import { color, mix, positionWorldDirection } from 'three/tsl';
import { buildView, groundHeightAt, outline, partOutline, staysOn, type PartShape, type BuiltView, type ViewState } from './view.js';

export type Backend = 'WebGPU' | 'WebGL 2';
export type { ViewState } from './view.js';
export type { WalkPlace } from './walk/locate.js';

import { axesOf, focusOf, framing, glide, wellFramed, type Lens, type Pose, type Scenery, type Subject } from './controls/frame.js';
import { CLOSE, partSubject, pieceSubject, solidsNear } from './subject.js';
import { DEFAULTS, type Settings } from '../storage/settings.js';
import { samePoint, type ViewMode, type ViewPoint } from './controls/point.js';

export interface PickHit { nodeId: string; point: Point2 }

/** A piece to look at. */
export type Aim = { id: string; picked: Point2 | null } | { part: PartShape };

export interface CityScene {
  /** resolves once the GPU backend is ready */
  ready: Promise<Backend>;
  setView(v: ViewState): void;
  /** outlines a piece inside a building, or nothing */
  setPart(p: PartShape | null): void;
  /** walk: the next click on the ground drops the walker there (on the nearest road) */
  setMode(m: ViewMode): void;
  /** how it moves and draws */
  setSettings(s: Settings): void;
  onPick(fn: (hit: PickHit | null) => void): void;
  /** where the camera is, and about how far off what it looks at is, m; null before there's a city */
  camera(): { point: ViewPoint; span: number } | null;
  /** puts the camera somewhere it was (walking: only where there are roads), going there or at once */
  lookFrom(p: ViewPoint, glide?: boolean): void;
  /** what the camera turns about and nears: a piece (`picked`: where), one inside it, or nothing */
  aim(p: Aim | null): void;
  /** goes to a good view of a piece, of one inside it, or (null) of the whole city, unless it's well in view already */
  frame(p: Aim | null): void;
  /** outlines a piece as if the cursor were on it, or none */
  hover(id: string | null): void;
  /** plays a view of the tour, fading from the one before, or (null) ends it: the camera goes back to where it was, unless it's to `stay` */
  show(s: Showing | null, stay?: boolean): void;
  pauseShow(paused: boolean): void;
  /** the views to come, soonest first, so what's near them is made before they show */
  showNext(paths: Path[]): void;
  /** the ground (bridges and water too) as drawn, and what the camera takes in; null before there's a city */
  sight(): { ground: GroundAt; lens: Lens } | null;
  /** the piece under the cursor, as it changes, and where the cursor is in the view, and the view's width; null for none */
  onHover(fn: (at: { id: string; x: number; y: number; width: number } | null) => void): void;
  /** the camera has moved, and come to rest */
  onRest(fn: (/** it went there by itself, to frame something */ led: boolean) => void): void;
  /** the scene changed mode by itself (e.g. leaving walk) */
  onModeChange(fn: (m: ViewMode) => void): void;
  /** whether the walker has been dropped in (walk mode waits for a click first) */
  onWalking(fn: (walking: boolean) => void): void;
  /** where the walker is, as it changes; null when not walking */
  onPlace(fn: (place: WalkPlace | null) => void): void;
  dispose(): void;
}

// Walking: a sky gradient, hazy at the horizon, and fog in the horizon's color so the ground
// fades into the sky (and the site's edge is hidden from most of the city).
const HORIZON = 0xc9d6e2, ZENITH = 0x6f9fd0;
const WALK_FOG = { near: 300, far: 3000 };
const SELECT = 0xe8925f;
/** how long the camera stays still to have come to rest, ms */
const REST = 600;

export function createCityScene(container: HTMLElement): CityScene {
  // WebGPURenderer uses WebGPU where available and falls back to WebGL 2.
  const renderer = new THREE.WebGPURenderer({ antialias: true });
  // 1.5 unless it's set otherwise: on a high-DPI screen 2 shades ~78 % more pixels for a barely visible gain.
  let settings = DEFAULTS;
  const sharpen = () => renderer.setPixelRatio(Math.min(window.devicePixelRatio, settings.sharpness));
  sharpen();
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap; // PCFSoftShadowMap was removed in r186
  renderer.toneMapping = TONE_MAPPING;
  container.appendChild(renderer.domElement);
  const dom = renderer.domElement;
  // Map labels, drawn over the 3D view (after it, so they sit on top).
  const labels = new LabelOverlay(container);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(SKY);
  const fog = new THREE.Fog(SKY, 2500, 7000);
  scene.fog = fog;

  let siteSize = 0;
  const site = () => siteSize || 10000;
  let built: BuiltView | null = null;

  const flyCam = new THREE.PerspectiveCamera(45, 1, 2, 20000);
  const mapCam = new THREE.OrthographicCamera(-500, 500, 500, -500, 1, 40000);
  const fly = new FlyControls(flyCam, dom, () => built?.floorAt, site);
  const map = new MapControls(mapCam, dom, site);
  const walkCam = new THREE.PerspectiveCamera(60, 1, 0.1, 6000);
  const walker = new WalkControls(walkCam, dom, () => built?.surfaceAt);
  let mode: ViewMode = 'fly';
  /** in walk mode: the camera choosing where to drop in (fly or map), until the walker is placed */
  let picking: 'fly' | 'map' | null = null;
  fly.enabled = true;
  const camera = (): THREE.Camera => (mode === 'walk' && !picking ? walkCam : (mode === 'map' || picking === 'map') ? mapCam : flyCam);
  const walkFog = new THREE.Fog(HORIZON, WALK_FOG.near, WALK_FOG.far);
  const skyNode = mix(color(HORIZON), color(ZENITH), positionWorldDirection.y.max(0).pow(0.6));
  let networkFor: RegionNode | null = null, network: RoadNetwork | null = null;
  let walkingFn: ((w: boolean) => void) | null = null;
  let placeFn: ((p: WalkPlace | null) => void) | null = null;
  // The walker's place, looked up as they move (indexed once per city view).
  let locate: ((p: Point2) => WalkPlace) | null = null, locatedAt: Point2 | null = null, placeShown = '';
  function updatePlace() {
    if (!view || !placeFn) return;
    const p = walker.pos;
    if (locatedAt && Math.hypot(p[0] - locatedAt[0], p[1] - locatedAt[1]) < 1) return;
    locatedAt = [p[0], p[1]];
    locate ??= locator(view.tree, view.names);
    const place = locate(p), k = JSON.stringify(place);
    if (k !== placeShown) { placeShown = k; placeFn(place); }
  }
  function clearPlace() { locatedAt = null; placeShown = ''; placeFn?.(null); }
  walker.onLeave = () => { setMode('fly'); modeFn?.('fly'); };

  const { sun } = addLights(scene);
  sun.shadow.mapSize.set(4096, 4096);
  soften(sun.shadow);
  // The shadow map only changes when the city does (the sun and its shadow box are fixed to
  // the site), so it isn't redrawn every frame: re-rendering the ground into 4096² each frame
  // was a large share of the cost of orbiting. After a change it's redrawn for a second, since
  // new materials can compile asynchronously and miss a single frame.
  sun.shadow.autoUpdate = false;
  let shadowUntil = 0;
  const refreshShadows = () => { shadowUntil = performance.now() + 1000; };

  let selection: THREE.Group | null = null;
  let hover: THREE.Group | null = null;
  let view: ViewState | null = null;
  /** what the map's labels are to be, where that's changed since they were gathered */
  let relabel: (() => LabelSources) | null = null;
  let cascade: Cascade | null = null, cascadeSize = 0;
  let modeFn: ((m: ViewMode) => void) | null = null;

  /** The ground at the center of a view, and how fine it's seen there; under the camera where it looks at the sky. */
  function focusAt({ at: [x, y, z], yaw, pitch }: Pose): Focus {
    const ground = built?.groundAt ?? (() => 0), hit = rayGround([x, y, z], axesOf(yaw, pitch).ahead, ground, flyCam.far);
    const d = hit ? Math.hypot(hit[0] - x, hit[1] - y, hit[2] - z) : Math.max(1, y - ground(x, z));
    return { on: hit ? [hit[0], hit[2]] : [x, z], pixel: (d * 2 * Math.tan((flyCam.fov * Math.PI) / 360)) / (dom.height || 1) };
  }

  /** The cascade follows the ground point at the center of the view. */
  function updateCascade(next: Focus[]) {
    if (!cascade) return;
    // Walking: every level is worth painting (0), centered on the walker.
    if (mode === 'walk' && !picking) { cascade.update(walker.pos, 0); return; }
    if (mode === 'map' || picking === 'map') { cascade.update([map.center.x, map.center.y], map.groundPerPixel()); return; }
    const { on, pixel } = focusAt(fly.pose());
    cascade.update(on, pixel, next);
  }

  /** The ground near the camera, drawn sharp for this very view (cascade/sharp.ts). */
  const buffer = new THREE.Vector2(), forward = new THREE.Vector3(), corner = new THREE.Vector3();
  function drawSharp() {
    if (!cascade) return;
    renderer.getDrawingBufferSize(buffer);
    const view = (camera: SharpView['camera'], height: number): SharpView => ({ camera, height, width: buffer.x, tall: buffer.y });
    if (mode === 'map' || picking === 'map') {
      const pixel = map.width / buffer.x, across = Math.max(map.width, (map.width * buffer.y) / buffer.x);
      let size = 400;
      while (size < across * 1.4) size *= 2;
      // zoomed far out, the cascade is as fine as the screen
      cascade.updateNear(pixel > 2 ? null : { size, focus: [map.center.x, map.center.y] }, pixel);
      cascade.sharp.draw(renderer, view(mapCam, 0));
      return;
    }
    const walking = mode === 'walk' && !picking, cam = walking ? walkCam : flyCam, ground = built?.groundAt;
    if (!ground) return;
    cam.updateMatrixWorld();
    const p = cam.position, under = Math.min(p.y - 0.5, ground(p.x, p.z));
    cam.getWorldDirection(forward);
    // The plane goes under all the ground seen nearest (what's under it would fall off the picture's foot),
    // but not so far that the picture gets coarse.
    const low = [-0.9, 0, 0.9].flatMap(x => {
      corner.set(x, -1, 0.5).unproject(cam).sub(p).normalize();
      const hit = rayGround([p.x, p.y, p.z], corner.toArray() as Vec3, ground, 6000);
      return hit ? [hit[1]] : [];
    });
    const near = low.length ? Math.min(...low) : under, clear = Math.max(0.5, p.y - (low.length ? low.reduce((a, b) => a + b, 0) / low.length : under));
    const height = Math.min(p.y - 0.5 * clear, Math.max(near, p.y - 1.5 * clear));
    cascade.updateNear(sharpWindow([p.x, p.z], [forward.x, forward.z], clear), (clear * 2 * Math.tan((cam.fov * Math.PI) / 360)) / buffer.y);
    cascade.sharp.draw(renderer, view(cam, height));
  }

  /** The sun's shadow box follows the view (the owner: boxes' shadows were streaky): sized by how far
   *  the camera is from what it looks at, from 300 m across up to the whole site, centered on that
   *  point. Both are snapped (sizes in powers of √2, centers to an eighth of the box), and the shadow
   *  map is redrawn only when the box steps, never every frame. Off the box there are no shadows. */
  const SUN = new THREE.Vector3(-0.9, 0.9, 1.0).normalize();
  let shadowKey = '';
  function updateShadowBox() {
    let at: [number, number, number] | null = null, dist = Infinity;
    if (mode === 'walk' && !picking) { at = [walker.pos[0], walkCam.position.y - 1.7, walker.pos[1]]; dist = 100; }
    else if (show.now?.path.low) { const p = flyCam.position; at = [p.x - 60 * Math.sin(fly.yaw), p.y - 3, p.z - 60 * Math.cos(fly.yaw)]; dist = 120; }
    else {
      const hit = fly.focus();
      if (hit) { at = [hit[0], hit[1], hit[2]]; const o = flyCam.position; dist = Math.hypot(hit[0] - o.x, hit[1] - o.y, hit[2] - o.z); }
    }
    const most = site() * 0.6;
    let half = most;
    if (at) { half = 150; while (half < dist * 1.2 && half < most) half *= Math.SQRT2; half = Math.min(half, most); }
    const step = half / 4, c = at && half < most ? [Math.round(at[0] / step) * step, at[1], Math.round(at[2] / step) * step] : [0, at?.[1] ?? 0, 0];
    const key = `${c[0]},${c[2]},${half}`;
    if (key === shadowKey) return;
    shadowKey = key;
    const r = Math.max(half * 3, 2000), depth = half * 1.5 + 800;
    sun.target.position.set(c[0], c[1], c[2]);
    sun.position.set(c[0] + SUN.x * r, c[1] + SUN.y * r, c[2] + SUN.z * r);
    sun.target.updateMatrixWorld();
    sun.updateMatrixWorld();
    const cam = sun.shadow.camera;
    cam.left = -half; cam.right = half; cam.top = half; cam.bottom = -half;
    cam.near = Math.max(1, r - depth); cam.far = r + depth;
    cam.updateProjectionMatrix();
    // Biases in meters, kept small: the depth bias is a share of the depth range (a fixed -0.0005 of
    // ~2 km lifted shadows a meter off their objects), the normal bias about the shadow filter's reach.
    const texel = (half * 2) / sun.shadow.mapSize.x;
    sun.shadow.bias = -Math.max(0.05, texel * 0.5) / (cam.far - cam.near);
    sun.shadow.normalBias = texel * 1.5;
    sun.shadow.needsUpdate = true;
  }

  const clearOutline = (g: THREE.Group | null) => {
    if (!g) return;
    scene.remove(g);
    g.traverse(o => { if (o instanceof THREE.Line) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); } });
  };

  function fitToSite(size: number, centerHeight: number) {
    if (size === siteSize) return;
    siteSize = size;
    // The sun (low, ~35°, off to the camera's left) and its shadow box follow the view.
    shadowKey = '';
    fog.near = size * 1.25;
    fog.far = size * 3.5;
    // Frame the whole site: fly from the default three-quarter view, the map from above.
    fly.lookFrom([size * 1.05, centerHeight + size * 0.85, size * 1.05], [0, centerHeight, 0]);
    map.center.set(0, 0);
    map.width = size * 1.1;
  }

  function setMode(m: ViewMode) {
    if (m === mode) return;
    stay();
    const was = mode;
    if (was === 'walk') leaveWalk(m);
    if (m === 'walk') {
      // Choose where to drop in with the camera you were using.
      picking = was === 'map' ? 'map' : 'fly';
      mode = 'walk';
      dom.style.cursor = 'crosshair';
      unhover();
      return;
    }
    if (was === 'walk') { /* placed by leaveWalk */ } else if (m === 'map') {
      // Over the ground point the fly camera was looking at, about as wide as it saw.
      const f = fly.focus();
      if (f) {
        map.center.set(f[0], f[2]);
        const dist = flyCam.position.distanceTo(new THREE.Vector3(...f));
        map.width = dist * 2 * Math.tan((flyCam.fov * Math.PI) / 360) * flyCam.aspect;
      }
    } else {
      // Looking north at the map's center, from about as far as the map was wide.
      const g = built?.floorAt?.(map.center.x, map.center.y) ?? 0;
      const d = map.width * 0.7;
      fly.lookFrom([map.center.x, g + d * 0.7, map.center.y + d * 0.7], [map.center.x, g, map.center.y]);
    }
    mode = m;
    enable(m);
    unhover();
  }

  function enable(m: 'map' | 'fly') {
    fly.enabled = m === 'fly';
    map.enabled = m === 'map';
    // Fog is by depth: the map camera sits two site-widths up, so fog would gray the whole map.
    scene.fog = m === 'map' ? null : fog;
  }

  /** Drop the walker at the road nearest a ground point, facing along the road. */
  function dropIn(p: Point2) {
    if (!view) return;
    if (networkFor !== view.tree) { network = new RoadNetwork(roadFootprints(view.tree)); networkFor = view.tree; }
    walker.network = network;
    const at = network!.nearest(p);
    const lines = [...(view.tree.data?.roads ?? []), ...(view.tree.data?.streets ?? [])].map(r => r.points);
    // Along the road, the way with more room: dropped near a road's end, the way the camera faced
    // often looked off the end, and walking forward went nowhere.
    let yaw = headingAlong(lines, at, picking === 'map' ? 0 : fly.yaw);
    if (network!.room(at, yaw + Math.PI, 50) > network!.room(at, yaw, 50) + 5) yaw += Math.PI;
    walker.place(at, yaw);
    picking = null;
    fly.enabled = map.enabled = false;
    walker.enabled = true;
    dom.style.cursor = '';
    scene.fog = walkFog;
    scene.backgroundNode = skyNode;
    unhover();
    clearOutline(selection); selection = null;
    walkingFn?.(true);
    locatedAt = null;
  }

  /** Back to `to` from walking, placed to look at where the walker stood. */
  function leaveWalk(to: ViewMode) {
    const wasPicking = picking;
    picking = null;
    walker.enabled = false;
    walker.release();
    dom.style.cursor = '';
    scene.backgroundNode = null;
    walkingFn?.(false);
    clearPlace();
    if (wasPicking) return;
    const [x, z] = walker.pos, g = built?.floorAt?.(x, z) ?? 0;
    if (to === 'map') { map.center.set(x, z); map.width = 300; }
    else fly.lookFrom([x + Math.sin(walker.yaw) * 60, g + 40, z + Math.cos(walker.yaw) * 60], [x, g, z]);
  }

  function cameraNow(): { point: ViewPoint; span: number } | null {
    if (!siteSize) return null;
    if (show.on) return shownFrom; // (the tour is nowhere the user has gone)
    if (going) return going.to; // (where it's about to be)
    if (mode === 'walk' && !picking) return { point: { mode: 'walk', at: [...walker.pos, walker.yaw, walker.pitch] }, span: 100 };
    if (mode === 'map' || picking === 'map') return { point: { mode: 'map', at: [map.center.x, map.center.y, map.width] }, span: map.width };
    const p = flyCam.position, f = fly.focus();
    return { point: { mode: 'fly', at: [p.x, p.y, p.z, fly.yaw, fly.pitch] }, span: f ? Math.hypot(f[0] - p.x, f[1] - p.y, f[2] - p.z) : Math.max(20, fly.height()) };
  }
  const flown = ({ at, yaw, pitch }: Pose): ViewPoint => ({ mode: 'fly', at: [...at, yaw, pitch] });
  function lookFrom(p: ViewPoint, glides = false) {
    const { mode: to, at } = p;
    if (show.on) { shownFrom = { point: p, span: 1 }; return; } // (once the tour is over)
    stay();
    const moves = glides && to === mode;
    setMode(to);
    if (to === 'walk') {
      dropIn([at[0], at[1]]);
      walker.yaw = at[2]; walker.pitch = at[3];
    } else if (to === 'map') goMap([at[0], at[1]], at[2], moves);
    else goFly({ at: [at[0], at[1], at[2]], yaw: at[3], pitch: at[4] }, moves);
    seen = cameraNow()?.point ?? null; restless = 0;
    modeFn?.(to);
  }

  // Going somewhere takes a moment, so it's plain which way it went; anything the user does with the camera stops it.
  const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  let going: { to: { point: ViewPoint; span: number }; ms: number; since: number | null; at(t: number): void } | null = null;
  /** the camera was last moved by going somewhere, not by the user */
  let led = false;
  const stay = () => { going = null; led = false; };
  function start(to: { point: ViewPoint; span: number }, ms: number, at: (t: number) => void, glides: boolean) {
    led = true;
    if (glides && settings.glide && !calm?.matches) going = { to, ms, since: null, at }; else { going = null; at(1); }
  }
  function goFly(to: Pose, glides = true) {
    const from = fly.pose(), ground = built?.floorAt ?? (() => 0), far = site() * 6, a = focusOf(from, ground, far, Math.max(20, fly.height())), b = focusOf(to, ground, far, a.d), way = glide(from, to, a, b);
    start({ point: flown(to), span: b.d }, way.ms, t => fly.take(way.at(t)), glides);
  }
  function goMap(to: Point2, width: number, glides = true) {
    const from: Point2 = [map.center.x, map.center.y], was = map.width, far = Math.hypot(to[0] - from[0], to[1] - from[1]), rise = Math.max(0, far - Math.max(was, width));
    start({ point: { mode: 'map', at: [...to, width] }, span: width }, 600, t => {
      const e = t * t * (3 - 2 * t);
      map.center.set(from[0] + (to[0] - from[0]) * e, from[1] + (to[1] - from[1]) * e);
      map.width = t >= 1 ? width : Math.exp(Math.log(was) * (1 - e) + Math.log(width) * e) + rise * Math.sin(Math.PI * e);
    }, glides);
  }
  /** (the time counts from the first frame: a new view may hold that up) */
  function keepGoing(now: number) {
    if (!going) return;
    going.since ??= now;
    const { ms, since, at } = going, t = Math.min(1, (now - since) / ms);
    at(t);
    if (t >= 1) going = null;
  }

  // The tour: the camera is the show's, and what's selected isn't outlined.
  const show = new Show(dom, p => (built?.live?.ready(placesOf(p)) ?? true) && (!cascade || (cascade.ready(focusAt(placesOf(p)[0])) && (show.now?.path !== p || cascade.isSharp)))), tourFog = new THREE.Fog(HORIZON, 4000, 15000);
  let shownFrom: { point: ViewPoint; span: number } | null = null, showsNext: Path[] = [];
  /** Where the camera is going: the tour's views, or the end of the way it's on. */
  const NOWHERE: Ahead = { now: [], next: [] };
  let heading: { to: unknown; ahead: Ahead } | null = null;
  function whereTo(): Ahead {
    if (show.on) return { now: show.now ? placesOf(show.now.path) : [], next: showsNext.filter(p => p !== show.now?.path).map(placesOf) };
    if (!going || going.to.point.mode !== 'fly') return NOWHERE;
    if (heading?.to !== going.to) heading = { to: going.to, ahead: { now: [], next: [[poseOf(going.to.point)]] } };
    return heading.ahead;
  }
  function play(s: Showing | null, stays = false) {
    if (s) {
      if (!show.on) { stay(); shownFrom = cameraNow(); setMode('fly'); modeFn?.('fly'); unhover(); fly.enabled = false; }
      show.play(s);
    } else if (show.on) {
      show.stop();
      fly.enabled = true;
      scene.backgroundNode = null; scene.fog = fog; showsNext = [];
      if (!stays && shownFrom) lookFrom(shownFrom.point);
    }
    const quiet = show.on;
    if (selection) selection.visible = !quiet;
    if (partLines) partLines.visible = !quiet;
  }

  const subjectAt = (p: Aim): Subject | null => {
    const ground = built?.floorAt;
    if (!view || !ground) return null;
    return 'part' in p ? partSubject(view.tree, p.part, ground) : pieceSubject(view.tree, p.id, p.picked, ground, standsIn(view));
  };
  /** whether this stage's view has its buildings standing */
  const standsIn = (v: ViewState) => Math.min(v.currentStage, v.generatedThrough) >= v.stages.findIndex(s => s.id === 'layout');
  function aim(p: Aim | null) {
    const s = p && subjectAt(p);
    fly.pivot = s ? { at: s.center, reach: s.radius } : null;
  }
  function frame(p: Aim | null) {
    if (!view || (mode === 'walk' && !picking)) return;
    const whole = !p || ('id' in p && p.id === view.tree.id), s = subjectAt(p ?? { id: view.tree.id, picked: null });
    if (!s) return;
    const aspect = (dom.clientWidth || 1) / (dom.clientHeight || 1);
    if (mode === 'map' || picking === 'map') {
      const xs = s.points.map(q => q[0]), zs = s.points.map(q => q[2]), [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
      const size = Math.max(x1 - x0, (z1 - z0) * aspect, 15), { x, y } = map.center, w = map.width, h = w / aspect;
      if (size > 0.2 * w && x0 > x - 0.48 * w && x1 < x + 0.48 * w && z0 > y - 0.48 * h && z1 < y + 0.48 * h) return;
      goMap([s.center[0], s.center[2]], Math.min(1.2 * site(), size / (whole ? 0.9 : 0.6)));
      return;
    }
    const up = Math.tan((flyCam.fov * Math.PI) / 360), lens: Lens = { up, side: up * aspect }, ground = built!.floorAt!;
    const but = p && 'part' in p ? ('building' in p.part ? p.part.building : null) : p?.id ?? null;
    const solids = s.radius < CLOSE && standsIn(view) ? solidsNear(view.tree, [s.center[0], s.center[2]], 6 * s.radius + 150, new Set(but ? [but] : []), ground) : [];
    const scenery: Scenery = { solids, ground };
    if (wellFramed(s, going?.to.point.mode === 'fly' ? poseOf(going.to.point) : fly.pose(), lens, scenery)) return;
    goFly(framing(s, lens, fly.yaw, scenery, whole ? 0.85 : undefined));
  }
  const poseOf = ({ at }: ViewPoint): Pose => ({ at: [at[0], at[1], at[2]], yaw: at[3], pitch: at[4] });

  // Told once the camera has moved and then stayed still a while, no button held.
  let restFn: ((led: boolean) => void) | null = null, seen: ViewPoint | null = null, restless = 0;
  function updateRest(now: number) {
    const p = cameraNow()?.point;
    if (!p) return;
    if (!seen || !samePoint(p, seen)) { if (seen) restless = now; seen = p; }
    else if (restless && now - restless > REST) { restless = 0; restFn?.(led); }
  }

  let part: PartShape | null = null, partLines: THREE.Group | null = null;
  function setPart(p: PartShape | null) {
    part = p;
    clearOutline(partLines); partLines = null;
    if (!p || !view || !built?.groundAt || (mode === 'walk' && !picking)) return;
    partLines = partOutline(view.tree, p, SELECT, built.groundAt);
    if (partLines) scene.add(partLines);
  }

  function setView(v: ViewState) {
    // Labels and the walker's place follow the city, its names and the stage shown; a new
    // selection or height alone doesn't change them. (Gathered once the map shows them.)
    if (!view || view.tree !== v.tree || view.names !== v.names || view.currentStage !== v.currentStage || view.generatedThrough !== v.generatedThrough) {
      const shown = new Set(v.stages.slice(0, Math.min(v.currentStage, v.generatedThrough) + 1).map(s => s.id));
      relabel = () => labelSources(v.tree, v.names, shown);
      locate = null; locatedAt = null;
    }
    // What can stay as it is does: a selection only moves its outline, and an edit that leaves the ground as
    // it was draws again what looks otherwise.
    const before = view;
    view = v;
    if (built && before && staysOn(before, v)) {
      if (built.update(v, changedPieces(before.tree, v.tree))) {
        if (before.tree !== v.tree) refreshShadows();
        drawOutlines(v);
        return;
      }
    }
    if (built) { scene.remove(built.group); built.dispose(); }
    const b = v.tree.geometry.footprint[0]?.[0];
    const size = b ? Math.max(...b.map(p => Math.abs(p[0]))) * 2 : 0;
    // The cascade's level count follows the site size.
    if (size && size !== cascadeSize) { cascade?.dispose(); cascade = new Cascade(size); cascadeSize = size; }
    built = buildView(v, cascade ?? undefined);
    scene.add(built.group);
    if (built.live) built.live.onChange = refreshShadows;
    refreshShadows();
    if (b) fitToSite(size, groundHeightAt(v.tree, 0, 0));
    drawOutlines(v);
  }

  function drawOutlines(v: ViewState) {
    clearOutline(selection);
    unhover();
    selection = v.selectedId && !(mode === 'walk' && !picking) ? outline(v.tree, v.selectedId, SELECT, 1, built?.groundAt) : null;
    if (selection) scene.add(selection);
    setPart(part);
  }

  // Picking: a left click without a drag raycasts the current stage's meshes.
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  let pickFn: ((hit: PickHit | null) => void) | null = null;
  let down: { x: number; y: number } | null = null;

  function hitAt(e: PointerEvent): PickHit | null {
    if (!built) return null;
    const r = dom.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera());
    const hits = raycaster.intersectObjects(built.pickables.map(p => p.mesh), false);
    const h = hits[0];
    if (!h || h.faceIndex == null) return null;
    const p = built.pickables.find(pk => pk.mesh === h.object)!;
    const point: Point2 = [h.point.x, h.point.z];
    const nodeId = p.nodeIdAt ? p.nodeIdAt(point) : p.nodeIdForFace?.(h.faceIndex) ?? null;
    return nodeId ? { nodeId, point } : null;
  }

  const onDown = (e: PointerEvent) => { stay(); down = e.button === 0 ? { x: e.clientX, y: e.clientY } : null; };
  let hoverId: string | null = null;
  const onUp = (e: PointerEvent) => {
    if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 4) { down = null; return; }
    down = null;
    if (mode === 'walk') {
      if (picking) { const p = groundPointAt(e); if (p) dropIn(p); }
      return;
    }
    pickFn?.(hitAt(e));
  };

  function groundPointAt(e: PointerEvent): Point2 | null {
    if (!built) return null;
    const r = dom.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera());
    const h = raycaster.intersectObjects(built.pickables.map(p => p.mesh), false)[0];
    return h ? [h.point.x, h.point.z] : null;
  }
  let hoverQueued: PointerEvent | null = null;
  // No hover while a button is held (dragging): a raycast and an outline every frame of a drag
  // made moving the camera crawl at 30 km.
  const onMove = (e: PointerEvent) => { if (e.buttons === 0) hoverQueued = e; else hoverFn?.(null); };
  let hoverFn: ((at: { id: string; x: number; y: number; width: number } | null) => void) | null = null;
  function unhover() { clearOutline(hover); hover = null; hoverId = null; hoverFn?.(null); }
  dom.addEventListener('pointerdown', onDown);
  dom.addEventListener('pointerup', onUp);
  dom.addEventListener('pointermove', onMove);
  const onLeave = () => { hoverQueued = null; unhover(); };
  const onKey = (e: KeyboardEvent) => { if (/^(Key[WASDQE])$/.test(e.code) && !['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement | null)?.tagName ?? '')) stay(); };
  dom.addEventListener('pointerleave', onLeave);
  dom.addEventListener('wheel', stay, { passive: true });
  window.addEventListener('keydown', onKey);

  function updateHover() {
    if (!hoverQueued || !view) return;
    if (mode === 'walk') { hoverQueued = null; return; }
    const e = hoverQueued;
    hoverQueued = null;
    const hit = hitAt(e), r = dom.getBoundingClientRect();
    hoverFn?.(hit && { id: hit.nodeId, x: e.clientX - r.left, y: e.clientY - r.top, width: r.width });
    hoverOn(hit?.nodeId ?? null);
  }
  function hoverOn(piece: string | null) {
    if (!view) return;
    const id = piece !== view.selectedId ? piece : null;
    if (id === hoverId) return; // same region: keep its outline
    hoverId = id;
    clearOutline(hover);
    hover = id ? outline(view.tree, id, SELECT, 0.4, built?.groundAt) : null;
    if (hover) scene.add(hover);
  }

  function resize() {
    const { clientWidth: w, clientHeight: h } = container;
    if (w === 0 || h === 0) return;
    renderer.setSize(w, h, false);
    flyCam.aspect = walkCam.aspect = w / h;
    flyCam.updateProjectionMatrix();
    walkCam.updateProjectionMatrix();
  }
  const observer = new ResizeObserver(resize);
  observer.observe(container);
  resize();

  let disposed = false;
  let last = performance.now();
  const ready = renderer.init().then(() => {
    if (disposed) throw new Error('disposed');
    renderer.setAnimationLoop(() => {
      const now = performance.now(), dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      keepGoing(now);
      const pose = show.frame(now, dt);
      if (pose) { fly.take(pose); scene.backgroundNode = skyNode; scene.fog = show.now!.path.low ? walkFog : tourFog; }
      updateHover(); // at most one hover raycast per frame
      const onMap = mode === 'map' || picking === 'map';
      if (mode === 'walk' && !picking) { walker.update(dt); updatePlace(); }
      else if (onMap) map.update();
      else fly.update(dt);
      updateRest(now);
      updateCascade(whereTo().next.flatMap(v => [v[0], v[Math.floor(v.length / 2)]]).map(focusAt));
      built?.live?.update(onMap ? null : (camera() as THREE.PerspectiveCamera), dom.clientHeight, whereTo());
      // No shadows on the map (the owner): looking straight down they only clutter it. Back in fly
      // or walk the map is redrawn, since the city may have changed meanwhile.
      const shadows = !onMap && settings.shadows;
      if (sun.castShadow !== shadows) { sun.castShadow = shadows; if (shadows) refreshShadows(); }
      if (!onMap) updateShadowBox();
      if (shadows && performance.now() < shadowUntil) sun.shadow.needsUpdate = true;
      drawSharp();
      renderer.render(scene, camera());
      show.drawn(now);
      if (onMap && relabel) { labels.setSources(relabel()); relabel = null; }
      labels.draw(onMap && settings.labels ? { cx: map.center.x, cz: map.center.y, gpp: map.width / (dom.clientWidth || 1), w: dom.clientWidth, h: dom.clientHeight } : null);
    });
    const backend = renderer.backend as { isWebGPUBackend?: boolean };
    return backend.isWebGPUBackend ? 'WebGPU' : 'WebGL 2';
  });

  return {
    ready,
    setView,
    setPart,
    setMode,
    camera: cameraNow,
    setSettings(s) {
      const was = settings;
      settings = s;
      fly.turning = walker.turning = s.turnSpeed; fly.flying = s.moveSpeed;
      if (was.sharpness !== s.sharpness) { sharpen(); resize(); }
    },
    lookFrom,
    aim,
    frame,
    onHover(fn) { hoverFn = fn; },
    hover: hoverOn,
    show: play,
    pauseShow(p) { show.paused = p; },
    showNext(paths) { showsNext = paths; },
    sight() {
      const ground = built?.floorAt, up = Math.tan((flyCam.fov * Math.PI) / 360);
      return ground ? { ground, lens: { up, side: (up * (dom.clientWidth || 1)) / (dom.clientHeight || 1) } } : null;
    },
    onRest(fn) { restFn = fn; },
    onPick(fn) { pickFn = fn; },
    onModeChange(fn) { modeFn = fn; },
    onWalking(fn) { walkingFn = fn; },
    onPlace(fn) { placeFn = fn; },
    dispose() {
      disposed = true;
      observer.disconnect();
      dom.removeEventListener('pointerdown', onDown);
      dom.removeEventListener('pointerup', onUp);
      dom.removeEventListener('pointermove', onMove);
      dom.removeEventListener('pointerleave', onLeave);
      dom.removeEventListener('wheel', stay);
      window.removeEventListener('keydown', onKey);
      renderer.setAnimationLoop(null);
      fly.dispose();
      walker.dispose();
      map.dispose();
      labels.dispose();
      built?.dispose();
      cascade?.dispose();
      clearOutline(selection);
      clearOutline(hover);
      clearOutline(partLines);
      show.dispose();
      renderer.dispose();
      dom.remove();
    },
  };
}
