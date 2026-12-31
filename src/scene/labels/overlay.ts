// Draws map labels on a 2D canvas laid over the 3D view. Styled after modern map apps (a guide, not
// a copy): a plain sans-serif in dark grays with a white halo, so names read over any tint or the
// near-black arterials; district names quieter, spaced capitals. Text is drawn at the screen's full
// pixel ratio (the 3D view is capped at 1.5, but blurry text reads worse than blurry ground).

import { layoutLabels, type LabelStyle, type MapView } from './layout.js';
import type { LabelSources } from './sources.js';

const FONT = 'Roboto, "Segoe UI", system-ui, -apple-system, sans-serif';

interface Look { size: number; weight: number; fill: string; halo: number; spacing?: number; upper?: boolean }
const LOOKS: Record<LabelStyle, Look> = {
  district: { size: 12, weight: 500, fill: '#5d6672', halo: 3, spacing: 1.6, upper: true },
  green: { size: 11.5, weight: 500, fill: '#2f6b3a', halo: 3 },
  place: { size: 11, weight: 500, fill: '#6a4a86', halo: 3 },
  A: { size: 12.5, weight: 500, fill: '#2b2f33', halo: 3.5 },
  C: { size: 11.5, weight: 500, fill: '#3c4043', halo: 3 },
  L: { size: 11, weight: 400, fill: '#4a4f54', halo: 3 },
};

export class LabelOverlay {
  readonly canvas = document.createElement('canvas');
  private ctx: CanvasRenderingContext2D;
  private sources: LabelSources | null = null;
  private widths = new Map<string, number>();
  private drawn = '';

  constructor(container: HTMLElement) {
    Object.assign(this.canvas.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', pointerEvents: 'none' });
    container.appendChild(this.canvas);
    this.ctx = this.canvas.getContext('2d')!;
  }

  setSources(s: LabelSources | null) { this.sources = s; this.drawn = ''; }

  private style(style: LabelStyle) {
    const k = LOOKS[style];
    this.ctx.font = `${k.weight} ${k.size}px ${FONT}`;
    this.ctx.letterSpacing = `${k.spacing ?? 0}px`;
    return k;
  }

  private measure = (text: string, style: LabelStyle) => {
    const key = `${style}|${text}`, k = LOOKS[style];
    let w = this.widths.get(key);
    if (w === undefined) {
      this.style(style);
      w = this.ctx.measureText(k.upper ? text.toUpperCase() : text).width;
      this.widths.set(key, w);
    }
    return { w, h: k.size * 1.2 };
  };

  /** Redraws for this view (null clears), only when the view or the labels changed. */
  draw(view: MapView | null) {
    const key = view && this.sources ? `${view.cx},${view.cz},${view.gpp},${view.w},${view.h}` : '';
    if (key === this.drawn) return;
    this.drawn = key;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const W = Math.round((view?.w ?? 0) * dpr), H = Math.round((view?.h ?? 0) * dpr);
    if (this.canvas.width !== W || this.canvas.height !== H) { this.canvas.width = W; this.canvas.height = H; }
    const ctx = this.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    if (!view || !this.sources) return;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
    for (const p of layoutLabels(this.sources, view, this.measure)) {
      const k = this.style(p.style), text = k.upper ? p.text.toUpperCase() : p.text;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.translate(p.x, p.y);
      ctx.rotate(p.angle);
      ctx.lineWidth = k.halo;
      ctx.strokeText(text, 0, 0);
      ctx.fillStyle = k.fill;
      ctx.fillText(text, 0, 0);
    }
  }

  dispose() { this.canvas.remove(); }
}
