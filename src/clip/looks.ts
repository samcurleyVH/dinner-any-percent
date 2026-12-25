import { clock, signed, type Tone, type View } from '../run';
import type { Look } from '../types';

export const W = 1280;
export const H = 720;
/** Each look gets squashed to this width and blown back up. This is the bad quality, on purpose. */
export const CRUNCH: Record<Look, number> = { splits: 560, hype: 520 };

export type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
export interface Picture { image: CanvasImageSource; width: number; height: number }

const COLOR: Record<Tone, string> = { ahead: '#3fe06a', behind: '#ff5a4e', gold: '#ffd21f', pb: '#4cb8ff', idle: '#aaaaaa' };

interface TextOptions { align?: CanvasTextAlign; outline?: number; max?: number }

function text(g: Ctx, s: string, x: number, y: number, font: string, color: string, { align = 'left', outline = 0, max }: TextOptions = {}) {
  g.font = font;
  g.textAlign = align;
  if (outline) {
    g.lineWidth = outline;
    g.lineJoin = 'round';
    g.strokeStyle = '#000';
    g.strokeText(s, x, y, max);
  }
  g.fillStyle = color;
  g.fillText(s, x, y, max);
}

function box(g: Ctx, x: number, y: number, w: number, h: number, color: string) {
  g.fillStyle = color;
  g.fillRect(x, y, w, h);
}

/** Fills the box, cropping whatever doesn't fit. */
function footage(g: Ctx, picture: Picture | null, x: number, y: number, w: number, h: number, filter = 'none') {
  if (!picture) return box(g, x, y, w, h, '#222');
  const scale = Math.max(w / picture.width, h / picture.height);
  const sw = w / scale, sh = h / scale;
  g.save();
  g.filter = filter;
  g.drawImage(picture.image, (picture.width - sw) / 2, (picture.height - sh) / 2, sw, sh, x, y, w, h);
  g.restore();
}

/** Look 1: LiveSplit on black, no effort. */
function splitsLook(g: Ctx, v: View, picture: Picture | null) {
  const f = 'Tahoma, Arial', left = 340;
  box(g, 0, 0, W, H, '#000');
  footage(g, picture, left, 0, W - left, 529);
  text(g, v.title, left / 2, 40, `bold 30px ${f}`, '#fff', { align: 'center', max: 320 });
  text(g, v.random ? 'Any% (Random Recipe)' : 'Any%', left / 2, 66, `19px ${f}`, '#ddd', { align: 'center' });
  text(g, String(v.attempt), left - 10, 66, `17px ${f}`, '#aaa', { align: 'right' });

  const rowH = Math.min(44, 352 / v.rows.length);
  v.rows.forEach((row, i) => {
    const y = 84 + i * rowH, base = y + rowH * 0.68, now = v.started && i === v.current, done = i < v.current;
    if (now) box(g, 0, y, left, rowH, '#2f55a8');
    else if (i % 2) box(g, 0, y, left, rowH, '#141414');
    text(g, row.name, 10, base, `20px ${f}`, '#fff', { max: 182 });
    if (row.delta !== null) text(g, signed(row.delta), left - 72, base, `20px ${f}`, COLOR[row.tone], { align: 'right' });
    text(g, clock(row.ms), left - 10, base, `20px ${f}`, now || done ? '#fff' : '#aaa', { align: 'right' });
  });

  text(g, clock(v.ms, true), left - 10, 510, `bold 74px ${f}`, v.started ? COLOR[v.tone] : '#fff', { align: 'right', max: left - 20 });
  const stats: [string, string, string][] = [
    ['Previous Segment', v.segmentDelta === null ? '-' : signed(v.segmentDelta), v.segmentDelta === null ? '#fff' : COLOR[v.segmentDelta > 0 ? 'behind' : 'ahead']],
    [v.pbMs === null ? 'Target' : 'Personal Best', clock(v.pbMs ?? v.rows.at(-1)!.ms), '#fff'],
    ['Sum of Best', v.sumOfBest === null ? '-' : clock(v.sumOfBest), '#fff'],
  ];
  // Once the run is over the last row holds the final time, not the target.
  if (v.finished && v.pbMs === null) stats.splice(1, 1);
  stats.forEach(([name, value, color], i) => {
    text(g, name, 10, 560 + i * 32, `19px ${f}`, '#fff');
    text(g, value, left - 10, 560 + i * 32, `19px ${f}`, color, { align: 'right' });
  });
  text(g, `seed: ${v.seed}`, left + 20, 578, `24px ${f}`, '#888');
  text(g, 'no commentary (mouth full)', left + 20, 612, `24px ${f}`, '#888');
}

/** Look 11: giant timer, and the whole screen reacts to every split. */
function hypeLook(g: Ctx, v: View, picture: Picture | null, t: number, flash: boolean) {
  const f = 'Arial', bad = v.tone === 'behind' && !v.finished, color = v.started ? COLOR[v.tone] : '#fff';
  footage(g, picture, 0, 0, W, H, bad ? 'saturate(.35) contrast(1.2) brightness(.75)' : 'saturate(1.6) contrast(1.1)');
  if (bad && t % 0.6 < 0.3) {
    g.lineWidth = 40;
    g.strokeStyle = 'rgba(255,0,0,.7)';
    g.strokeRect(0, 0, W, H);
  }
  const mid: TextOptions = { align: 'center', outline: 16, max: 1200 };
  const shake = bad ? (Math.sin(t * 91) + Math.sin(t * 57)) * 4 : 0;
  text(g, clock(v.ms, true), W / 2 + shake, 660, `bold 190px ${f}`, color, { ...mid, outline: 22 });

  const headline = !v.started ? v.title.toUpperCase() : v.finished ? 'WE ATE' : bad ? "IT'S SO OVER" : v.current === 0 ? 'WE ARE COOKING' : "WE'RE SO BACK";
  text(g, headline, W / 2, 120, `italic 900 ${flash ? 116 : 84}px ${f}`, color, mid);
  const last = v.rows[v.current - 1];
  if (last && v.lastDelta !== null && (flash || v.finished)) {
    text(g, last.name.toUpperCase(), W / 2, 300, `italic 900 72px ${f}`, '#fff', mid);
    text(g, signed(v.lastDelta), W / 2, 440, `italic 900 150px ${f}`, color, mid);
  } else if (v.started && !v.finished) {
    text(g, `next: ${v.rows[v.current]!.name}`, W / 2, 178, `bold 38px ${f}`, '#fff', { ...mid, outline: 9 });
  }
}

export interface LookInput {
  look: Look;
  view: View;
  picture: Picture | null;
  /** Seconds, for the blinking and shaking. */
  t: number;
  /** How long a split stays on screen in the hype look, in run time. */
  flashMs: number;
}

export function drawLook(g: Ctx, { look, view, picture, t, flashMs }: LookInput) {
  if (look === 'splits') splitsLook(g, view, picture);
  else hypeLook(g, view, picture, t, view.sinceSplit < flashMs);
}

export const INTRO_S = 3;

/** The slot machine at the start. A hand-picked dinner skips the rolling. */
export function drawIntro(g: Ctx, v: View, names: string[], t: number) {
  const set = !v.random || t > 1.9;
  box(g, 0, 0, W, H, '#000');
  text(g, v.random ? 'random recipe any%' : 'dinner any%', W / 2, 170, 'bold 44px Tahoma, Arial', '#fff', { align: 'center' });
  const name = set ? v.title : names[Math.floor(t * 14) % names.length]!;
  text(g, name.toUpperCase(), W / 2, 390, `bold ${set ? 112 : 84}px Impact`, set ? COLOR.ahead : '#fff', { align: 'center', max: 1200 });
  text(g, set ? `seed ${v.seed} / attempt ${v.attempt}` : 'rolling seed...', W / 2, 500, '34px Tahoma, Arial', '#aaa', { align: 'center' });
}

const PB_LINES = ['dinner has been defeated', 'the smoke alarm is fine', 'verified by my mouth', 'chat, we ate'];
const SLOW_LINES = ['still ate though', 'the food does not know', 'blame the onions', 'timer was rigged'];

/** The plate gets the whole screen, with the score around it. */
export function drawEnding(g: Ctx, v: View, picture: Picture, t: number) {
  footage(g, picture, 0, 0, W, H, 'saturate(1.6) contrast(1.1)');
  const mid: TextOptions = { align: 'center', outline: 14, max: 1200 };
  text(g, v.newPb ? 'NEW PB' : 'NO PB', W / 2, 120, 'bold 100px Impact', v.newPb ? COLOR.gold : COLOR.behind, mid);
  text(g, clock(v.ms), W / 2, 600, `bold ${Math.round(200 * Math.max(1, 3 - t * 8))}px Impact`, v.newPb ? COLOR.pb : '#fff', mid);
  const lines = v.newPb ? PB_LINES : SLOW_LINES;
  const versus = v.pbMs === null ? 'first clear' : `${signed(v.ms - v.pbMs)} vs PB`;
  if (t > 1) text(g, `${versus} / ${lines[Math.floor(v.ms / 1000) % lines.length]!}`, W / 2, 675, 'bold 42px Tahoma, Arial', '#fff', mid);
}

const small = new OffscreenCanvas(1, 1);
const s = small.getContext('2d')!;

function shrink(g: Ctx, width: number) {
  small.width = width;
  small.height = Math.round((width * H) / W);
  s.drawImage(g.canvas, 0, 0, small.width, small.height);
}

export function crunch(g: Ctx, width: number) {
  shrink(g, width);
  g.drawImage(small, 0, 0, W, H);
}

/** The export version: also saves each frame as an awful JPEG. */
export async function fry(g: Ctx, width: number) {
  shrink(g, width);
  const bitmap = await createImageBitmap(await small.convertToBlob({ type: 'image/jpeg', quality: 0.32 }));
  g.drawImage(bitmap, 0, 0, W, H);
  bitmap.close();
}
