import { useSyncExternalStore } from 'react';

export type Route =
  | { name: 'home' }
  | { name: 'plan'; id: string }
  | { name: 'run'; id: string }
  | { name: 'studio'; id: string }
  | { name: 'recipes' }
  | { name: 'edit'; id: string }
  | { name: 'settings' };

export function parseHash(hash: string): Route {
  const [name = '', ...rest] = hash.replace(/^#?\/?/, '').split('/');
  let id = rest.join('/');
  try {
    id = decodeURIComponent(id);
  } catch {
    id = '';
  }
  if ((name === 'plan' || name === 'run' || name === 'studio' || name === 'edit') && id) return { name, id };
  if (name === 'recipes' || name === 'settings') return { name };
  return { name: 'home' };
}

export function href(route: Route): string {
  if (route.name === 'home') return '#/';
  return 'id' in route ? `#/${route.name}/${encodeURIComponent(route.id)}` : `#/${route.name}`;
}

/** `replace` leaves no history entry, for pages that stop existing once you move on. */
export function go(route: Route, { replace = false } = {}): void {
  if (replace) location.replace(href(route));
  else location.hash = href(route);
}

function subscribe(listener: () => void) {
  addEventListener('hashchange', listener);
  return () => removeEventListener('hashchange', listener);
}

export function useRoute(): Route {
  return parseHash(useSyncExternalStore(subscribe, () => location.hash));
}
