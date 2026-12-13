import { useEffect, useState } from 'react';

export type Route =
  | { name: 'home' }
  | { name: 'storage' }
  | { name: 'trash' }
  | { name: 'compare'; ids: string[] }
  | { name: 'editor'; id: string }
  | { name: 'results'; id: string }
  | { name: 'shared'; payload: string };

export function parseHash(hash: string): Route {
  const parts = hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  if (parts[0] === 'storage') return { name: 'storage' };
  if (parts[0] === 'trash') return { name: 'trash' };
  if (parts[0] === 'compare') return { name: 'compare', ids: (parts[1] ?? '').split(',').filter(Boolean) };
  if (parts[0] === 'shared') return { name: 'shared', payload: parts[1] ?? '' };
  if (parts[0] === 'sim' && parts[1])
    return parts[2] === 'results' ? { name: 'results', id: parts[1] } : { name: 'editor', id: parts[1] };
  return { name: 'home' };
}
export const href = {
  home: () => '#/',
  storage: () => '#/storage',
  trash: () => '#/trash',
  compare: (ids: string[]) => `#/compare/${ids.join(',')}`,
  editor: (id: string) => `#/sim/${id}`,
  results: (id: string) => `#/sim/${id}/results`,
};
export function useRoute(): Route {
  const [route, setRoute] = useState(() => parseHash(location.hash));
  useEffect(() => {
    const on = () => setRoute(parseHash(location.hash));
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return route;
}
