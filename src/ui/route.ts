import { useSyncExternalStore } from 'react';

/** Pages live after the # so the app works from any folder and without a server. */
export function go(path: string) {
  location.hash = path;
}
function subscribe(changed: () => void) {
  addEventListener('hashchange', changed);
  return () => {
    removeEventListener('hashchange', changed);
  };
}
export const useRoute = () =>
  useSyncExternalStore(subscribe, () => location.hash.replace(/^#/, '') || '/');
