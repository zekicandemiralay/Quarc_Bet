import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from './api';

/**
 * Fetches `path` and keeps the last answer on screen while asking again. `every`: also refresh on that interval
 * (ms) and when the app comes back to the front. A null path asks nothing.
 */
export default function useData(path, { every = 0 } = {}) {
  const [state, setState] = useState({ path: null, data: null, error: null, loading: !!path });
  const controller = useRef(null);

  const load = useCallback(async () => {
    if (!path) return;
    controller.current?.abort();
    const mine = new AbortController();
    controller.current = mine;
    setState((s) => ({ ...s, loading: true }));
    try {
      const data = await api(path, { signal: mine.signal });
      setState({ path, data, error: null, loading: false });
    } catch (error) {
      if (error.name === 'AbortError') return;
      setState((s) => ({ path, data: s.path === path ? s.data : null, error, loading: false }));
    }
  }, [path]);

  useEffect(() => {
    load();
    if (!every) return () => controller.current?.abort();
    const timer = setInterval(() => document.visibilityState === 'visible' && load(), every);
    const back = () => document.visibilityState === 'visible' && load();
    document.addEventListener('visibilitychange', back);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', back);
      controller.current?.abort();
    };
  }, [load, every]);

  // `stale`: what is shown answers an earlier question (another filter); it is dimmed rather than blanked.
  return { ...state, stale: state.path !== path, reload: load };
}
