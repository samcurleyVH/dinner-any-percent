/** Text layout that needs only a measuring function, so it can be tested without a canvas. */

export type MeasureAt = (text: string, size: number) => number;

const ELLIPSIS = '\u2026';
const DIGITS = '0123456789';
const segmenter = new Intl.Segmenter('en', { granularity: 'grapheme' });

/** Shrink from `maxSize` to `minSize`; if it is still too wide, cut and add an ellipsis. */
export function fitText(
  text: string,
  maxWidth: number,
  maxSize: number,
  minSize: number,
  measure: MeasureAt,
): { text: string; size: number } {
  for (let size = maxSize; size >= minSize; size--) {
    if (measure(text, size) <= maxWidth) return { text, size };
  }
  const chars = Array.from(segmenter.segment(text), (s) => s.segment);
  while (chars.length > 0) {
    chars.pop();
    const cut = chars.join('').trimEnd() + ELLIPSIS;
    if (measure(cut, minSize) <= maxWidth) return { text: cut, size: minSize };
  }
  return { text: '', size: minSize };
}

export interface Glyph {
  char: string;
  x: number;
}

/** Put every digit in a cell as wide as the widest digit, so changing numbers never move. */
export function layoutDigits(
  text: string,
  measure: (char: string) => number,
): { glyphs: Glyph[]; width: number } {
  const cell = Math.max(...Array.from(DIGITS, measure));
  const glyphs: Glyph[] = [];
  let x = 0;
  for (const char of text) {
    const w = measure(char);
    const isDigit = DIGITS.includes(char);
    glyphs.push({ char, x: isDigit ? x + (cell - w) / 2 : x });
    x += isDigit ? cell : w;
  }
  return { glyphs, width: x };
}
