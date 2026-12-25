import interRegular from '@fontsource/inter/files/inter-latin-400-normal.woff2?url';
import interRegularExt from '@fontsource/inter/files/inter-latin-ext-400-normal.woff2?url';
import interBold from '@fontsource/inter/files/inter-latin-700-normal.woff2?url';
import interBoldExt from '@fontsource/inter/files/inter-latin-ext-700-normal.woff2?url';
import jostBold from '@fontsource/jost/files/jost-latin-700-normal.woff2?url';
import jostBoldExt from '@fontsource/jost/files/jost-latin-ext-700-normal.woff2?url';

/**
 * Private family names. If the page also loads Inter through CSS, those faces load lazily and
 * could be picked before they are ready; ours cannot be confused with them.
 */
export const INTER = 'Overlay Inter';
export const JOST = 'Overlay Jost';

const LATIN =
  'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD';
const LATIN_EXT =
  'U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C4,U+2113,U+2C60-2C7F,U+A720-A7FF';

const FACES: [family: string, weight: string, url: string, range: string][] = [
  [INTER, '400', interRegular, LATIN],
  [INTER, '400', interRegularExt, LATIN_EXT],
  [INTER, '700', interBold, LATIN],
  [INTER, '700', interBoldExt, LATIN_EXT],
  [JOST, '700', jostBold, LATIN],
  [JOST, '700', jostBoldExt, LATIN_EXT],
];

let ready: Promise<void> | null = null;

async function load(): Promise<void> {
  // A window keeps its fonts on `document`, a worker on the global scope.
  const fonts =
    typeof document === 'undefined'
      ? (globalThis as unknown as { fonts: FontFaceSet }).fonts
      : document.fonts;
  // FontFace.load() rejects when a file is missing or broken, so nothing falls back silently.
  const faces = await Promise.all(
    FACES.map(([family, weight, url, unicodeRange]) => {
      const absolute = new URL(url, globalThis.location.href).href;
      return new FontFace(family, `url("${absolute}") format("woff2")`, { weight, unicodeRange }).load();
    }),
  );
  for (const face of faces) fonts.add(face);
}

/** Resolves once every weight the overlay uses is loaded. Rejects, and can be retried, on failure. */
export function loadOverlayFonts(): Promise<void> {
  ready ??= load().catch((error: unknown) => {
    ready = null;
    throw error;
  });
  return ready;
}
