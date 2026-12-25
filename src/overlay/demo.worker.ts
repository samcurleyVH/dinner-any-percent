import type { LayoutId } from '../core/types';
import { FIXTURES, type FixtureId } from './fixtures';
import { loadOverlayFonts } from './fonts';
import { LAYOUTS } from './layouts';
import { drawOverlay } from './render';

/** Draws one fixture off the main thread and answers with a hash of its pixels. */
self.onmessage = async (event: MessageEvent<{ layoutId: LayoutId; fixture: FixtureId; finalCard: boolean }>) => {
  const { layoutId, fixture, finalCard } = event.data;
  await loadOverlayFonts();
  const { width, height } = LAYOUTS[layoutId];
  const ctx = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true })!;
  drawOverlay(ctx, FIXTURES[fixture], layoutId, { finalCard });
  const digest = await crypto.subtle.digest('SHA-256', ctx.getImageData(0, 0, width, height).data);
  self.postMessage(
    Array.from(new Uint8Array(digest).slice(0, 6), (b) => b.toString(16).padStart(2, '0')).join(''),
  );
};
