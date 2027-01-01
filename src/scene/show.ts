// The tour's pictures: each view is moved through for its time, then the next fades in over the last frame of it. (Two views aren't drawn at
// once: that would take two of everything.) The next is made ready while the one before is seen, and waited for before it's shown.

import type { Pose } from './controls/frame.js';

/** A way of the camera over its time, 0 to 1 and a little on. `low`: down among the buildings. */
export interface Path { at(t: number): Pose; low: boolean }
export interface Showing { path: Path; /** s */ seconds: number; /** it's been seen for its time */ done(): void; /** it has begun to show */ begun?(): void }

/** s */
const FADE = 1.2;
/** how far past its end a view goes on while the next is made ready */
const ON = 1.25;
/** the longest the next is waited for, s: with what's there before it still moving, then behind a still of it */
const WAIT = 5, HELD = 3;
/** frames behind the still before it fades: what's just been put in place is taken in by the first, and drawn by the next */
const SETTLE = 3;

/** Where the camera is along a path, for what's to be made for it. The same path gives the same places. */
const places = new WeakMap<Path, Pose[]>();
export function placesOf(p: Path): Pose[] {
  let l = places.get(p);
  if (!l) places.set(p, l = [0, 0.25, 0.5, 0.75, 1, ON].map(t => p.at(t)));
  return l;
}

export class Show {
  now: Showing | null = null;
  paused = false;
  private next: Showing | null = null;
  private veil = document.createElement('canvas');
  /** how long it's moved, s */
  private moved = 0;
  /** since when the next has been waited for, and the still has stood, ms; and frames drawn behind it */
  private asked = 0;
  private held: number | null = null;
  private frames = 0;
  private told = false;

  /** `ready`: whether all that's near the camera on a path has been made. */
  constructor(private canvas: HTMLCanvasElement, private ready: (p: Path) => boolean) {
    Object.assign(this.veil.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', pointerEvents: 'none', opacity: '0' });
    canvas.parentElement!.appendChild(this.veil);
  }

  /** The tour is on, though its first view may not be showing yet. */
  get on() { return !!(this.now ?? this.next); }

  play(s: Showing) { if (!this.next) this.asked = performance.now(); this.next = s; }
  stop() { this.now = this.next = this.held = null; this.paused = false; this.veil.style.transition = ''; this.veil.style.opacity = '0'; }

  /** The camera for this frame; null while it's still the user's. */
  frame(nowMs: number, dt: number): Pose | null {
    const s = this.now;
    if (!s) return null;
    if (this.held !== null) {
      if (this.frames >= SETTLE && (nowMs - this.held > 1000 * HELD || this.ready(s.path))) {
        this.held = null;
        this.veil.style.transition = `opacity ${FADE}s ease-in-out`; this.veil.style.opacity = '0';
        s.begun?.();
      }
    } else if (!this.paused) this.moved += dt;
    if (this.moved >= s.seconds && !this.told) { this.told = true; s.done(); }
    return s.path.at(Math.min(ON, this.moved / (s.seconds + FADE)));
  }

  /** After a frame is drawn: once the next is ready, a still of it is kept, and the next put behind that. */
  drawn(nowMs: number) {
    this.frames++;
    if (!this.next || (nowMs - this.asked < 1000 * WAIT && !this.ready(this.next.path))) return;
    this.veil.width = this.canvas.width; this.veil.height = this.canvas.height;
    this.veil.getContext('2d')!.drawImage(this.canvas, 0, 0);
    this.veil.style.transition = ''; this.veil.style.opacity = '1';
    this.now = this.next; this.next = null;
    this.held = nowMs; this.frames = 0; this.moved = 0; this.told = false;
  }

  dispose() { this.veil.remove(); }
}
