import type { LayoutId } from '../core/types';
import { FIXTURES, type FixtureId } from './fixtures';
import { loadOverlayFonts } from './fonts';
import { LAYOUTS } from './layouts';
import { drawOverlay } from './render';

const params = new URLSearchParams(location.search);

/** A stand-in for footage: a pan of food seen from above, in the footage rectangle only. */
function drawFood(ctx: CanvasRenderingContext2D, layoutId: LayoutId) {
  const { x, y, w, h } = LAYOUTS[layoutId].footage;
  const bright = params.get('bg') === 'bright';
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  const board = ctx.createLinearGradient(x, y, x + w, y + h);
  board.addColorStop(0, bright ? '#FFFDF5' : '#C99A62');
  board.addColorStop(1, bright ? '#E9E4D6' : '#8F5F34');
  ctx.fillStyle = board;
  ctx.fillRect(x, y, w, h);
  const disc = (cx: number, cy: number, r: number, color: string) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
  };
  const cx = x + w / 2;
  const cy = y + h / 2;
  const r = Math.min(w, h) * 0.46;
  disc(cx, cy, r, bright ? '#FFFFFF' : '#3A3734');
  disc(cx, cy, r * 0.9, bright ? '#FFF3D0' : '#A8481E');
  const foods = ['#E2B04A', '#6F8F3A', '#D9632B', '#F0D9A8', '#8E2F1C'];
  for (let i = 0; i < 26; i++) {
    const angle = i * 2.4;
    const distance = r * 0.8 * Math.sqrt(i / 26);
    disc(cx + Math.cos(angle) * distance, cy + Math.sin(angle) * distance, r * 0.1, foods[i % foods.length]!);
  }
  ctx.restore();
}

function render(layoutId: LayoutId, fixture: FixtureId, displayWidth: number, finalCard: boolean): HTMLCanvasElement {
  const { width, height } = LAYOUTS[layoutId];
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  canvas.style.width = `${displayWidth}px`;
  const ctx = canvas.getContext('2d')!;
  drawFood(ctx, layoutId);
  drawOverlay(ctx, FIXTURES[fixture], layoutId, { finalCard });
  return canvas;
}

const layoutIds = Object.keys(LAYOUTS) as LayoutId[];
const fixtureIds = Object.keys(FIXTURES) as FixtureId[];

/** Every fixture, plus the final card for finished runs where the layout has one. */
function variants(layoutId: LayoutId): [FixtureId, finalCard: boolean][] {
  return fixtureIds.flatMap((id): [FixtureId, boolean][] =>
    layoutId !== 'wide' && FIXTURES[id].phase === 'finished' ? [[id, false], [id, true]] : [[id, false]],
  );
}

async function hash(data: Uint8ClampedArray<ArrayBuffer>): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest).slice(0, 6), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Same pixels when drawn twice, when drawn after another view, and in a worker. */
async function check(): Promise<string> {
  const lines: string[] = [];
  const worker = new Worker(new URL('./demo.worker.ts', import.meta.url), { type: 'module' });
  const askWorker = (layoutId: LayoutId, fixture: FixtureId, finalCard: boolean) =>
    new Promise<string>((resolve) => {
      worker.onmessage = (e: MessageEvent<string>) => resolve(e.data);
      worker.onerror = (e) => resolve(`worker error: ${e.message}`);
      worker.postMessage({ layoutId, fixture, finalCard });
    });
  for (const layoutId of layoutIds) {
    const { width, height } = LAYOUTS[layoutId];
    const canvas = new OffscreenCanvas(width, height);
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    const draw = (fixture: FixtureId, finalCard: boolean) => {
      ctx.clearRect(0, 0, width, height);
      drawOverlay(ctx, FIXTURES[fixture], layoutId, { finalCard });
      return hash(ctx.getImageData(0, 0, width, height).data);
    };
    for (const [fixture, card] of variants(layoutId)) {
      const first = await draw(fixture, card);
      await draw('long-names', false);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#123456';
      ctx.globalAlpha = 0.5;
      const second = await draw(fixture, card);
      const kept = ctx.textAlign === 'center' && ctx.fillStyle === '#123456' && ctx.globalAlpha === 0.5;
      ctx.reset();
      const inWorker = await askWorker(layoutId, fixture, card);
      const ok = first === second && kept && first === inWorker;
      lines.push(`${ok ? 'ok  ' : 'FAIL'} ${layoutId} ${fixture}${card ? ' (card)' : ''} ${first} ${second} ${inWorker} state kept: ${kept}`);
    }
  }
  worker.terminate();
  return lines.join('\n');
}

async function main() {
  await loadOverlayFonts();
  const layoutId = params.get('layout') as LayoutId | null;
  const fixture = params.get('fixture') as FixtureId | null;
  const width = Number(params.get('width'));

  if (params.has('check')) {
    const pre = document.createElement('pre');
    pre.textContent = await check();
    document.body.append(pre);
  } else if (layoutId && fixture) {
    document.body.append(render(layoutId, fixture, width || LAYOUTS[layoutId].width, params.has('card')));
  } else {
    document.body.classList.add('gallery');
    for (const id of layoutId ? [layoutId] : layoutIds) {
      const section = document.createElement('section');
      const heading = document.createElement('h2');
      heading.textContent = id;
      section.append(heading);
      for (const [name, card] of variants(id)) {
        const figure = document.createElement('figure');
        const caption = document.createElement('figcaption');
        caption.textContent = card ? `${name}, final card` : name;
        figure.append(caption, render(id, name, width || (id === 'wide' ? 900 : 420), card));
        section.append(figure);
      }
      document.body.append(section);
    }
  }
  document.title = 'ready';
}

void main().catch((error: unknown) => {
  document.title = 'failed';
  document.body.append(String(error));
});
