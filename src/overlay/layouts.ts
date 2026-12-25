import type { LayoutId, LayoutInfo } from '../core/types';

/**
 * Where the footage goes in each output format. 'contain' keeps the whole picture, so if the
 * footage is not exactly 16:9 the caller must paint the leftover bars (black) before the overlay.
 */
export const LAYOUTS: Record<LayoutId, LayoutInfo> = {
  wide: {
    id: 'wide',
    width: 1920,
    height: 1080,
    footage: { x: 480, y: 0, w: 1440, h: 810 },
    footageFit: 'contain',
  },
  'vertical-full': {
    id: 'vertical-full',
    width: 1080,
    height: 1920,
    footage: { x: 0, y: 0, w: 1080, h: 1920 },
    footageFit: 'cover',
  },
  'vertical-boxed': {
    id: 'vertical-boxed',
    width: 1080,
    height: 1920,
    footage: { x: 0, y: 516, w: 1080, h: 608 },
    footageFit: 'contain',
  },
};
