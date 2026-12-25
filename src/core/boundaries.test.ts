import { parseSync } from 'vite';
import { expect, it } from 'vitest';

const files = import.meta.glob<string>(['./**/*.{ts,tsx}', '!./**/*.test.{ts,tsx}'], { query: '?raw', import: 'default', eager: true });
const BROWSER_IO = new Set(['indexedDB', 'localStorage', 'sessionStorage', 'document', 'window', 'navigator', 'fetch', 'location']);

/** Walks the parsed code instead of searching the text, so a recipe or comment can say "window". */
function leaks(node: any, file: string): string[] {
  if (!node || typeof node !== 'object') return [];
  const found = Object.values(node).flatMap((child) => leaks(child, file));
  if (node.type === 'Identifier' && BROWSER_IO.has(node.name)) found.push(`${file} uses ${node.name}`);
  // Only imports and re-exports have a source. One that is not plain text can't be checked, so it fails too.
  if (node.source) {
    const path = String(node.source.value);
    if (!path.startsWith('.') || !new URL(path, `file:///src/core/${file}`).pathname.startsWith('/src/core/')) found.push(`${file} imports ${path}`);
  }
  return found;
}

it('keeps core free of the outside world', () => {
  expect(Object.keys(files)).toEqual(expect.arrayContaining(['./run.ts', './recipes/data/fish.ts']));
  const found = Object.entries(files).flatMap(([file, code]) => {
    const { program, errors } = parseSync(file, code);
    expect(errors).toEqual([]);
    return leaks(program, file);
  });
  expect(found).toEqual([]);
});
