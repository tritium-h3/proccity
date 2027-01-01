// The tour's pictures: each view is moved through for its time, then the next fades in over the last frame of it, once what's near its
// camera has been made. (Two views aren't drawn at once: that would take two of everything.)

import type { Pose } from './controls/frame.js';

export interface Showing { at(t: number): Pose; /** down among the buildings */ low: boolean; /** s */ seconds: number; /** it's been seen for its time */ done(): void; /** it has begun to show */ begun?(): void }

/** s */
const FADE = 1.2;
/** the longest the last picture stands while the next is made ready, ms; and the least, for what's drawn to settle */
const WAIT = 4000, LEAST = 250;

export class Show {
  now: Showing | null = null;
  paused = false;
  private next: Showing | null = null;
  private veil = document.createElement('canvas');
  /** how long it's moved, s; and since when the picture over it has stood, ms */
  private moved = 0;
  private held: number | null = null;
  private told = false;

  constructor(private canvas: HTMLCanvasElement) {
    Object.assign(this.veil.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', pointerEvents: 'none', opacity: '0' });
    canvas.parentElement!.appendChild(this.veil);
  }

  play(s: Showing) { this.next = s; if (!this.now) this.take(); }
  stop() { this.now = this.next = this.held = null; this.paused = false; this.veil.style.transition = ''; this.veil.style.opacity = '0'; }

  /** The camera for this frame. `ready`: what's near it has been made. */
  frame(nowMs: number, dt: number, ready: boolean): Pose | null {
    const s = this.now;
    if (!s) return null;
    if (this.held !== null) {
      const stood = nowMs - this.held;
      if (stood > WAIT || (stood > LEAST && ready)) { this.held = null; this.veil.style.transition = `opacity ${FADE}s ease-in-out`; this.veil.style.opacity = '0'; s.begun?.(); }
    } else if (!this.paused) this.moved += dt;
    if (this.moved >= s.seconds && !this.told) { this.told = true; s.done(); }
    // (it goes on a little, if the next isn't ready)
    return s.at(Math.min(1.25, this.moved / (s.seconds + FADE)));
  }

  /** After a frame is drawn: the picture is kept, and the next view put behind it. */
  drawn(nowMs: number) {
    if (!this.next || !this.now) return;
    this.veil.width = this.canvas.width; this.veil.height = this.canvas.height;
    this.veil.getContext('2d')!.drawImage(this.canvas, 0, 0);
    this.veil.style.transition = ''; this.veil.style.opacity = '1';
    this.held = nowMs;
    this.take();
  }
  private take() { this.now = this.next; this.next = null; this.moved = 0; this.told = false; if (this.held === null) this.now?.begun?.(); }

  dispose() { this.veil.remove(); }
}
