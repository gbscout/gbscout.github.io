/** Hash routing works at any address and needs no server rules on GitHub Pages. */
import { useEffect, useState } from 'preact/hooks';

export interface Route {
  path: string[];
  params: URLSearchParams;
}

export function readRoute(): Route {
  const [path, query = ''] = location.hash.replace(/^#\/?/, '').split('?');
  const decode = (s: string) => {
    try {
      return decodeURIComponent(s);
    } catch {
      return s;
    }
  };
  return { path: path.split('/').filter(Boolean).map(decode), params: new URLSearchParams(query) };
}

const changed = new EventTarget();

export function useRoute(): Route {
  const [route, setRoute] = useState(readRoute);
  useEffect(() => {
    const on = () => setRoute(readRoute());
    addEventListener('hashchange', on);
    changed.addEventListener('params', on);
    return () => {
      removeEventListener('hashchange', on);
      changed.removeEventListener('params', on);
    };
  }, []);
  return route;
}

type ParamValue = string | number | null | undefined | string[];

/** Updates parameters in place, without adding a step to the back button. */
export function setParams(patch: Record<string, ParamValue>) {
  const { path, params } = readRoute();
  for (const [k, v] of Object.entries(patch)) {
    params.delete(k);
    if (Array.isArray(v)) v.forEach((x) => params.append(k, x));
    else if (v !== null && v !== undefined && v !== '') params.set(k, String(v));
  }
  const q = params.toString();
  history.replaceState(null, '', `#/${path.map(encodeURIComponent).join('/')}${q ? `?${q}` : ''}`);
  changed.dispatchEvent(new Event('params'));
}

export const go = (hash: string) => {
  location.hash = hash;
};
