import type { ReactNode } from 'react';
import { useAppState } from '../hooks';
import { href } from '../router';

export function Page({ children, here }: { children: ReactNode; here?: 'recipes' | 'settings' }) {
  return (
    <div className="page">
      <header className="masthead">
        <a className="wordmark" href={href({ name: 'home' })}>
          Dinner <span>Speedrun</span>
        </a>
        <nav aria-label="Main">
          <a href={href({ name: 'recipes' })} aria-current={here === 'recipes' ? 'page' : undefined}>
            Recipes
          </a>
          <a href={href({ name: 'settings' })} aria-current={here === 'settings' ? 'page' : undefined}>
            Settings
          </a>
        </nav>
      </header>
      <main>{children}</main>
    </div>
  );
}

export function Missing({ what }: { what: string }) {
  return (
    <Page>
      <h1>Not here</h1>
      <p className="lead">That {what} isn’t saved on this Mac. It may have been removed.</p>
      <p>
        <a className="btn primary" href={href({ name: 'home' })}>
          Back to the start
        </a>
      </p>
    </Page>
  );
}

export function SaveWarning() {
  return useAppState().unsaved ? (
    <p className="save-warning" role="alert">
      <strong>Not saved yet.</strong> Chrome can’t write to storage. Keep this tab open; it retries every few seconds.
    </p>
  ) : null;
}
