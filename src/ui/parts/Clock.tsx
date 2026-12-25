import type { CSSProperties } from 'react';

/** Each character sits in a fixed cell, so the digits never shuffle sideways as they tick. */
export function Clock({ text, className = '' }: { text: string; className?: string }) {
  return (
    <span className={`clock ${className}`} style={{ '--n': text.length } as CSSProperties} role="text" aria-label={text}>
      {[...text].map((ch, i) => (
        <span key={i} aria-hidden="true" className={/\d/.test(ch) ? 'digit' : 'mark'}>
          {ch}
        </span>
      ))}
    </span>
  );
}
