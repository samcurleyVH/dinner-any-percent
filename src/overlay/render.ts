import { formatDelta, formatTime } from '../core/format';
import type { LayoutId, OverlayRow, OverlayView } from '../core/types';
import * as C from './colors';
import { INTER, JOST } from './fonts';
import { formatSpeed, splitTenths } from './format';
import { headlineDelta, pinnedWindow, rowCells, trailingWindow } from './rows';
import { fitText, layoutDigits } from './text';

export type OverlayContext = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

type Align = 'left' | 'right';
interface Font {
  family: string;
  weight: 400 | 700;
  /** Capital height as a share of the font size, for centring text vertically. */
  cap: number;
}

const REGULAR: Font = { family: INTER, weight: 400, cap: 0.727 };
const BOLD: Font = { family: INTER, weight: 700, cap: 0.727 };
const DISPLAY: Font = { family: JOST, weight: 700, cap: 0.7 };

const TENTHS_SCALE = 0.7;

/** Baseline that puts capitals and digits in the vertical middle of `centre`. */
const baselineFor = (font: Font, size: number, centre: number) =>
  Math.round(centre + (font.cap * size) / 2);

// ---------- Drawing helpers ----------

function setFont(ctx: OverlayContext, font: Font, size: number) {
  ctx.font = `${font.weight} ${size}px "${font.family}", sans-serif`;
}

function rect(ctx: OverlayContext, x: number, y: number, w: number, h: number, fill: string) {
  ctx.fillStyle = fill;
  ctx.fillRect(x, y, w, h);
}

function verticalGradient(
  ctx: OverlayContext,
  x: number,
  y: number,
  w: number,
  h: number,
  top: string,
  bottom: string,
) {
  const gradient = ctx.createLinearGradient(0, y, 0, y + h);
  gradient.addColorStop(0, top);
  gradient.addColorStop(1, bottom);
  ctx.fillStyle = gradient;
  ctx.fillRect(x, y, w, h);
}

/** Draws text, shrunk and then cut to fit. Returns the width it took. */
function drawText(
  ctx: OverlayContext,
  text: string,
  x: number,
  baseline: number,
  o: { font: Font; size: number; minSize?: number; maxWidth?: number; color: string; align?: Align },
): number {
  const measure = (t: string, size: number) => {
    setFont(ctx, o.font, size);
    return ctx.measureText(t).width;
  };
  const fitted = fitText(text, o.maxWidth ?? Infinity, o.size, o.minSize ?? o.size, measure);
  const width = measure(fitted.text, fitted.size);
  ctx.fillStyle = o.color;
  ctx.fillText(fitted.text, o.align === 'right' ? x - width : x, baseline);
  return width;
}

/** Letter-spaced capitals. Drawn by hand because not every browser has ctx.letterSpacing. */
function drawLabel(ctx: OverlayContext, text: string, x: number, baseline: number, size: number, color: string): number {
  setFont(ctx, BOLD, size);
  ctx.fillStyle = color;
  const spacing = Math.round(size * 0.14);
  let at = x;
  for (const char of text) {
    ctx.fillText(char, at, baseline);
    at += ctx.measureText(char).width + spacing;
  }
  return at - spacing - x;
}

function digits(ctx: OverlayContext, text: string, font: Font, size: number) {
  setFont(ctx, font, size);
  return layoutDigits(text, (char) => ctx.measureText(char).width);
}

/** Numbers in fixed-width cells, shrunk if they would pass `maxWidth`. */
function drawNumber(
  ctx: OverlayContext,
  text: string,
  x: number,
  centreY: number,
  o: { font?: Font; size: number; maxWidth?: number; color: string; align?: Align },
): number {
  const font = o.font ?? BOLD;
  let size = o.size;
  let laid = digits(ctx, text, font, size);
  if (o.maxWidth !== undefined && laid.width > o.maxWidth) {
    size = Math.floor((size * o.maxWidth) / laid.width);
    laid = digits(ctx, text, font, size);
  }
  const left = o.align === 'right' ? x - laid.width : x;
  const baseline = baselineFor(font, size, centreY);
  ctx.fillStyle = o.color;
  for (const { char, x: dx } of laid.glyphs) ctx.fillText(char, left + dx, baseline);
  return laid.width;
}

/** The main clock: whole seconds while running, smaller tenths once the time is final. */
function drawTimer(
  ctx: OverlayContext,
  view: OverlayView,
  x: number,
  centreY: number,
  o: { size: number; finalSize: number; maxWidth: number; align: Align },
) {
  const ms = Math.max(0, view.timerMs);
  const [main, tail] = view.phase === 'finished' ? splitTenths(ms) : [formatTime(ms), ''];
  const measure = (size: number) => {
    const mainLaid = digits(ctx, main, DISPLAY, size);
    const tailLaid = digits(ctx, tail, DISPLAY, Math.round(size * TENTHS_SCALE));
    return { mainLaid, tailLaid, width: mainLaid.width + tailLaid.width };
  };
  let size = tail ? o.finalSize : o.size;
  let laid = measure(size);
  if (laid.width > o.maxWidth) {
    size = Math.floor((size * o.maxWidth) / laid.width);
    laid = measure(size);
  }
  const left = o.align === 'right' ? x - laid.width : x;
  const baseline = baselineFor(DISPLAY, size, centreY);
  const color = C.ROLE_COLORS[view.timerRole];
  const gradient = ctx.createLinearGradient(0, baseline - DISPLAY.cap * size, 0, baseline);
  gradient.addColorStop(0, C.mix(color, '#FFFFFF', 0.4));
  gradient.addColorStop(0.55, color);
  gradient.addColorStop(1, C.mix(color, '#000000', 0.12));
  ctx.fillStyle = gradient;
  setFont(ctx, DISPLAY, size);
  for (const g of laid.mainLaid.glyphs) ctx.fillText(g.char, left + g.x, baseline);
  setFont(ctx, DISPLAY, Math.round(size * TENTHS_SCALE));
  for (const g of laid.tailLaid.glyphs) ctx.fillText(g.char, left + laid.mainLaid.width + g.x, baseline);
}

/** Tick or empty checkbox, right-aligned in the delta column. */
function drawGateMark(
  ctx: OverlayContext,
  kind: 'tick' | 'box',
  right: number,
  centreY: number,
  size: number,
  color: string,
) {
  const s = Math.round(size * 0.9);
  const x = right - s;
  const y = Math.round(centreY - s / 2);
  ctx.strokeStyle = color;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  if (kind === 'box') {
    ctx.lineWidth = 3;
    ctx.strokeRect(x + 1.5, y + 1.5, s - 3, s - 3);
    return;
  }
  ctx.lineWidth = Math.max(4, Math.round(size * 0.16));
  ctx.beginPath();
  ctx.moveTo(x + s * 0.08, y + s * 0.55);
  ctx.lineTo(x + s * 0.38, y + s * 0.84);
  ctx.lineTo(x + s * 0.94, y + s * 0.2);
  ctx.stroke();
}

// ---------- Shared blocks ----------

interface RowStyle {
  x: number;
  w: number;
  h: number;
  size: number;
  minNameSize: number;
  nameX: number;
  nameWidth: number;
  deltaRight: number;
  deltaWidth: number;
  timeRight: number;
  timeWidth: number;
}

function drawRow(ctx: OverlayContext, view: OverlayView, index: number, y: number, s: RowStyle) {
  const row: OverlayRow = view.rows[index]!;
  const cells = rowCells(row, view);
  const centre = y + s.h / 2;

  if (row.state === 'current') {
    verticalGradient(ctx, s.x, y, s.w, s.h, C.CURRENT_TOP, C.CURRENT_BOTTOM);
  } else if (index % 2 === 1) {
    rect(ctx, s.x, y, s.w, s.h, C.ALTERNATE_ROW);
  }
  if (index === view.flashIndex) {
    // Strongest behind the white name, faint behind the coloured delta so it stays readable.
    const color = row.tick || row.deltaMs === null ? C.TEXT : C.ROLE_COLORS[row.deltaRole];
    const glow = ctx.createLinearGradient(s.x, 0, s.x + s.w, 0);
    glow.addColorStop(0, C.withAlpha(color, 0.42));
    glow.addColorStop(0.6, C.withAlpha(color, 0.12));
    glow.addColorStop(1, C.withAlpha(color, 0.12));
    ctx.fillStyle = glow;
    ctx.fillRect(s.x, y, s.w, s.h);
    rect(ctx, s.x, y, 8, s.h, color);
  }

  drawText(ctx, row.name, s.nameX, baselineFor(REGULAR, s.size, centre), {
    font: REGULAR,
    size: s.size,
    minSize: s.minNameSize,
    maxWidth: s.nameWidth,
    color: cells.nameColor,
  });
  const { delta, time } = cells;
  if (delta.kind === 'text') {
    drawNumber(ctx, delta.text, s.deltaRight, centre, {
      size: s.size,
      maxWidth: s.deltaWidth,
      color: delta.color,
      align: 'right',
    });
  } else if (delta.kind !== 'none') {
    drawGateMark(ctx, delta.kind, s.deltaRight, centre, s.size, delta.color);
  }
  drawNumber(ctx, time.text, s.timeRight, centre, {
    size: s.size,
    maxWidth: s.timeWidth,
    color: time.color,
    align: 'right',
  });
}

function drawRows(ctx: OverlayContext, view: OverlayView, indices: number[], top: number, s: RowStyle) {
  indices.forEach((index, i) => {
    const y = top + i * s.h;
    drawRow(ctx, view, index, y, s);
    // A visible break where rows are hidden between the scrolling part and the pinned last row.
    if (i > 0 && index !== indices[i - 1]! + 1) rect(ctx, s.x, y - 2, s.w, 4, C.TEXT_SECONDARY);
  });
}

const attemptText = (view: OverlayView) => `#${view.attempt}`;

function seedLabel(view: OverlayView): string {
  return { random: 'SEED', set: 'SET SEED', daily: 'DAILY SEED' }[view.seedKind];
}

interface Stat {
  label: string;
  value: string;
}

/** Only the stats that exist. On a first run there is no Sum of Best, so its cell disappears. */
function stats(view: OverlayView, withSpeed: boolean): Stat[] {
  const out: Stat[] = [];
  const { comparisonLabel, comparisonFinalMs, sumOfBestMs, speed } = view;
  if (comparisonFinalMs !== null) out.push({ label: comparisonLabel, value: formatTime(comparisonFinalMs) });
  if (sumOfBestMs !== null) out.push({ label: 'Sum of Best', value: formatTime(sumOfBestMs) });
  if (withSpeed && speed !== null) out.push({ label: 'Footage speed', value: formatSpeed(speed) });
  return out;
}

// ---------- 1920 x 1080 ----------

const WIDE_ROWS_HEIGHT = 640;

function drawWide(ctx: OverlayContext, view: OverlayView) {
  const pad = 16;
  const right = 464;

  // Column: title
  rect(ctx, 0, 0, 480, 1080, C.PANEL);
  verticalGradient(ctx, 0, 0, 480, 120, C.PANEL_LIGHT, C.PANEL);
  rect(ctx, 0, 0, 480, 4, C.ACCENT);
  drawText(ctx, view.showName, pad, 54, { font: BOLD, size: 34, minSize: 26, maxWidth: 448, color: C.TEXT });
  const attemptWidth = drawNumber(ctx, attemptText(view), right, 86, {
    font: REGULAR,
    size: 28,
    color: C.TEXT_SECONDARY,
    align: 'right',
  });
  drawText(ctx, view.category, pad, baselineFor(REGULAR, 28, 86), {
    font: REGULAR,
    size: 28,
    minSize: 24,
    maxWidth: 448 - attemptWidth - 16,
    color: C.TEXT_SECONDARY,
  });

  // Column: splits
  const count = view.rows.length;
  const visible = Math.min(count, 10);
  const rowHeight = Math.min(80, Math.floor(WIDE_ROWS_HEIGHT / Math.max(1, visible)));
  drawRows(ctx, view, pinnedWindow(count, visible, view.currentIndex), 120, {
    x: 0,
    w: 480,
    h: rowHeight,
    size: 28,
    minNameSize: 22,
    nameX: pad,
    nameWidth: 240,
    deltaRight: 350,
    deltaWidth: 90,
    timeRight: right,
    timeWidth: 100,
  });
  rect(ctx, 0, 119, 480, 2, C.SEPARATOR);

  // Column: timer
  verticalGradient(ctx, 0, 760, 480, 170, C.PANEL_LIGHT, C.PANEL);
  rect(ctx, 0, 759, 480, 2, C.SEPARATOR);
  drawTimer(ctx, view, right, 845, { size: 120, finalSize: 104, maxWidth: 448, align: 'right' });

  // Column: info rows. Fields without a value are left out, not dashed.
  rect(ctx, 0, 929, 480, 2, C.SEPARATOR);
  const info: { label: string; value: string; color: string }[] = [];
  if (view.previousSegment) {
    const { deltaMs, role } = view.previousSegment;
    info.push({ label: 'Previous Segment', value: formatDelta(deltaMs, { tenths: true }), color: C.ROLE_COLORS[role] });
  }
  if (view.bestPossibleMs !== null) {
    info.push({ label: 'Best Possible Time', value: formatTime(view.bestPossibleMs), color: C.TEXT });
  }
  if (view.possibleTimeSaveMs !== null) {
    // An amount of time, not a comparison, so it carries no sign.
    const save = Math.max(0, view.possibleTimeSaveMs);
    info.push({ label: 'Possible Time Save', value: formatDelta(save, { tenths: true }).replace('+', ''), color: C.TEXT });
  }
  if (info.length < 3) info.push({ label: 'Comparing Against', value: view.comparisonLabel, color: C.TEXT });
  info.forEach(({ label, value, color }, i) => {
    const centre = 930 + 50 * i + 25;
    drawText(ctx, label, pad, baselineFor(REGULAR, 26, centre), { font: REGULAR, size: 26, color: C.TEXT_SECONDARY });
    drawNumber(ctx, value, right, centre, { size: 26, maxWidth: 180, color, align: 'right' });
  });

  // Seed plate
  verticalGradient(ctx, 480, 810, 1440, 150, C.PANEL_LIGHT, C.PANEL);
  rect(ctx, 480, 810, 8, 150, C.ACCENT);
  const labelWidth = drawLabel(ctx, seedLabel(view), 516, 852, 24, C.TEXT_SECONDARY);
  drawText(ctx, view.seedCode, 516 + labelWidth + 20, 852, { font: BOLD, size: 24, color: C.TEXT, maxWidth: 700 });
  drawText(ctx, view.recipeTitle, 514, 930, {
    font: DISPLAY,
    size: 72,
    minSize: 44,
    maxWidth: 1374,
    color: C.TEXT,
  });

  // Stats strip
  rect(ctx, 480, 960, 1440, 120, C.PANEL);
  rect(ctx, 480, 960, 1440, 2, C.SEPARATOR);
  const cells = stats(view, true);
  const cellWidth = 1440 / Math.max(1, cells.length);
  cells.forEach(({ label, value }, i) => {
    const x = 480 + Math.round(i * cellWidth);
    if (i > 0) rect(ctx, x, 980, 2, 80, C.SEPARATOR);
    drawText(ctx, label, x + 36, 1002, { font: REGULAR, size: 22, color: C.TEXT_SECONDARY });
    drawNumber(ctx, value, x + 36, 1038, { size: 40, color: C.TEXT });
  });

  // Frame between the column and the footage
  rect(ctx, 478, 0, 2, 1080, C.SEPARATOR);
}

// ---------- 1080 x 1920 ----------

const BOX = { x: 48, y: 288, w: 840 };
const INNER_LEFT = BOX.x + 24;
const INNER_RIGHT = BOX.x + BOX.w - 24;
const TITLE_HEIGHT = 96;
const TIMER_HEIGHT = 132;

function verticalRowStyle(h: number, size: number): RowStyle {
  return {
    x: BOX.x,
    w: BOX.w,
    h,
    size,
    minNameSize: Math.min(size, 28),
    nameX: INNER_LEFT,
    nameWidth: 456,
    deltaRight: 696,
    deltaWidth: 150,
    timeRight: INNER_RIGHT,
    timeWidth: 156,
  };
}

/** Recipe name with category, attempt and speed under it. */
function drawVerticalTitle(ctx: OverlayContext, view: OverlayView, y: number) {
  const width = INNER_RIGHT - INNER_LEFT;
  drawText(ctx, view.recipeTitle, INNER_LEFT, y + 49, {
    font: DISPLAY,
    size: 48,
    minSize: 34,
    maxWidth: width,
    color: C.TEXT,
  });
  const speedWidth =
    view.speed === null
      ? 0
      : drawNumber(ctx, formatSpeed(view.speed), INNER_RIGHT, y + 72, { size: 30, color: C.TEXT, align: 'right' });
  // The category is cut before the attempt number is.
  const attempt = attemptText(view);
  setFont(ctx, REGULAR, 30);
  const attemptWidth = ctx.measureText(attempt).width;
  const categoryWidth = drawText(ctx, view.category, INNER_LEFT, y + 83, {
    font: REGULAR,
    size: 30,
    minSize: 26,
    maxWidth: width - speedWidth - attemptWidth - 40,
    color: C.TEXT_SECONDARY,
  });
  drawText(ctx, attempt, INNER_LEFT + categoryWidth + 16, y + 83, { font: REGULAR, size: 30, color: C.TEXT_SECONDARY });
}

/** Clock on the left, one big delta and what it is measured against on the right. */
function drawVerticalTimer(ctx: OverlayContext, view: OverlayView, y: number) {
  rect(ctx, BOX.x, y, BOX.w, 2, C.SEPARATOR);
  const delta = headlineDelta(view);
  let used = 0;
  if (delta) {
    used = drawNumber(ctx, delta.text, INNER_RIGHT, y + 49, { size: 56, maxWidth: 260, color: delta.color, align: 'right' });
  }
  const against =
    view.comparisonFinalMs === null
      ? null
      : `${view.comparisonLabel} ${formatTime(view.comparisonFinalMs)}`;
  if (against) {
    const centre = delta ? y + 100 : y + 66;
    used = Math.max(used, drawNumber(ctx, against, INNER_RIGHT, centre, { font: REGULAR, size: 30, color: C.TEXT_SECONDARY, align: 'right' }));
  }
  drawTimer(ctx, view, INNER_LEFT, y + 67, {
    size: 128,
    finalSize: 112,
    maxWidth: INNER_RIGHT - INNER_LEFT - used - 24,
    align: 'left',
  });
}

/** Opt-in end card: every split at once, over the food. Rows tighten past 10 so the whole run still fits. */
function drawFinalCard(ctx: OverlayContext, view: OverlayView) {
  const count = Math.max(1, view.rows.length);
  const rowHeight = Math.max(48, Math.min(72, Math.floor(720 / count)));
  const visible = Math.min(view.rows.length, Math.floor(720 / rowHeight));
  const rowsHeight = visible * rowHeight;
  rect(ctx, BOX.x, BOX.y, BOX.w, TITLE_HEIGHT + rowsHeight + TIMER_HEIGHT, C.PANEL_OVER_FOOTAGE);
  rect(ctx, BOX.x, BOX.y - 6, BOX.w, 6, topLine(view));
  drawVerticalTitle(ctx, view, BOX.y);
  rect(ctx, BOX.x, BOX.y + TITLE_HEIGHT, BOX.w, 2, C.SEPARATOR);
  drawRows(
    ctx,
    view,
    pinnedWindow(view.rows.length, visible, view.currentIndex),
    BOX.y + TITLE_HEIGHT,
    verticalRowStyle(rowHeight, Math.min(38, Math.floor(rowHeight * 0.56))),
  );
  drawVerticalTimer(ctx, view, BOX.y + TITLE_HEIGHT + rowsHeight);
}

/** The line above the title. It takes the finish colour once the run is over. */
const topLine = (view: OverlayView) => (view.phase === 'finished' ? C.ROLE_COLORS[view.timerRole] : C.ACCENT);

function drawVerticalFull(ctx: OverlayContext, view: OverlayView, finalCard: boolean) {
  if (finalCard) {
    drawFinalCard(ctx, view);
    return;
  }
  rect(ctx, BOX.x, BOX.y, BOX.w, TITLE_HEIGHT + TIMER_HEIGHT, C.PANEL_OVER_FOOTAGE);
  rect(ctx, BOX.x, BOX.y - 6, BOX.w, 6, topLine(view));
  drawVerticalTitle(ctx, view, BOX.y);
  drawVerticalTimer(ctx, view, BOX.y + TITLE_HEIGHT);

  const indices = trailingWindow(view.rows.length, 3, view.currentIndex);
  rect(ctx, BOX.x, 1032, BOX.w, 72 * indices.length, C.PANEL_OVER_FOOTAGE);
  drawRows(ctx, view, indices, 1032, verticalRowStyle(72, 38));
}

function drawVerticalBoxed(ctx: OverlayContext, view: OverlayView, finalCard: boolean) {
  // Opaque around the footage, so nothing from an earlier frame can show through.
  verticalGradient(ctx, 0, 0, 1080, 516, C.PANEL_LIGHT, C.PANEL);
  rect(ctx, 0, 1124, 1080, 796, C.PANEL);

  // Above the safe box, where apps may cover it: nice to have only.
  drawText(ctx, view.showName, INNER_LEFT, 232, { font: BOLD, size: 40, minSize: 30, maxWidth: 792, color: C.TEXT });

  if (finalCard) {
    drawFinalCard(ctx, view);
    return;
  }
  rect(ctx, BOX.x, BOX.y - 6, BOX.w, 6, topLine(view));
  drawVerticalTitle(ctx, view, BOX.y);
  drawVerticalTimer(ctx, view, BOX.y + TITLE_HEIGHT);
  // Straddle the footage edges: 16:9 at this width is half a pixel short of 608.
  rect(ctx, 0, 514, 1080, 4, C.PANEL_LIGHT);
  rect(ctx, 0, 1122, 1080, 4, C.PANEL_LIGHT);

  const indices = trailingWindow(view.rows.length, 5, view.currentIndex);
  drawRows(ctx, view, indices, 1126, verticalRowStyle(62, 34));

  // Below the splits, clear of the bottom 320 px that posts lose.
  const extras: Stat[] = [{ label: seedLabel(view), value: view.seedCode }, ...stats(view, false).filter((s) => s.label !== view.comparisonLabel)];
  rect(ctx, BOX.x, 1452, BOX.w, 2, C.SEPARATOR);
  extras.forEach(({ label, value }, i) => {
    const x = INNER_LEFT + i * 480;
    drawText(ctx, label, x, 1498, { font: REGULAR, size: 28, color: C.TEXT_SECONDARY });
    drawText(ctx, value, x, 1546, { font: BOLD, size: 38, minSize: 28, maxWidth: 440, color: C.TEXT });
  });
}

// ---------- Entry point ----------

const DRAW: Record<LayoutId, (ctx: OverlayContext, view: OverlayView, finalCard: boolean) => void> = {
  wide: drawWide,
  'vertical-full': drawVerticalFull,
  'vertical-boxed': drawVerticalBoxed,
};

export interface OverlayOptions {
  /**
   * Cover the food with a card listing every split. Only for the vertical layouts, and only once
   * the run is finished; ignored otherwise.
   */
  finalCard?: boolean;
}

/**
 * Draws everything except the footage, in the layout's own pixels (see LAYOUTS). Draw the footage
 * first, then call this. An existing transform is respected, so a preview can scale the context.
 * Await loadOverlayFonts() first. Same view and options in, same pixels out.
 */
export function drawOverlay(
  ctx: OverlayContext,
  view: OverlayView,
  layoutId: LayoutId,
  { finalCard = false }: OverlayOptions = {},
): void {
  ctx.save();
  // Do not inherit anything the caller left set, apart from the transform and the clip.
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  ctx.filter = 'none';
  ctx.shadowColor = 'transparent';
  ctx.setLineDash([]);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.direction = 'ltr';
  ctx.fontKerning = 'normal';
  if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
  if ('wordSpacing' in ctx) ctx.wordSpacing = '0px';
  DRAW[layoutId](ctx, view, finalCard && view.phase === 'finished');
  ctx.restore();
  // save/restore does not cover the current path.
  ctx.beginPath();
}
