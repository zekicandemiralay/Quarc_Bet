import { create } from 'zustand';
import { apiUrl } from '../lib/api';

// Scores as they happen: one server-sent-events connection for the whole app, keyed by match id.
let source = null;
let retry = null;
let lastSeen = 0;
let stopWatching = null;

const useLive = create((set) => ({
  matches: {},
  connected: false,

  start() {
    if (source) return;
    const open = () => {
      source = new EventSource(apiUrl('/api/live/stream'), { withCredentials: true });
      lastSeen = Date.now();
      source.addEventListener('snapshot', (e) => {
        lastSeen = Date.now();
        set({ connected: true, matches: Object.fromEntries(JSON.parse(e.data).map((m) => [m.matchId, m])) });
      });
      source.addEventListener('match', (e) => {
        lastSeen = Date.now();
        const m = JSON.parse(e.data);
        set((s) => ({ matches: { ...s.matches, [m.matchId]: m } }));
      });
      source.addEventListener('ping', () => {
        lastSeen = Date.now();
      });
      source.onerror = () => {
        set({ connected: false });
        // The browser retries by itself unless the connection was refused outright.
        if (source?.readyState === EventSource.CLOSED) reopen();
      };
    };
    const reopen = () => {
      source?.close();
      clearTimeout(retry);
      retry = setTimeout(open, 4000);
    };
    open();
    // A phone that slept can hold a dead connection that never errors: the pings give it away.
    const watch = () => {
      if (document.visibilityState === 'visible' && source && Date.now() - lastSeen > 40000) {
        source.close();
        open();
      }
    };
    const timer = setInterval(watch, 10000);
    document.addEventListener('visibilitychange', watch);
    stopWatching = () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', watch);
    };
  },

  /** On sign-out: without a login the server refuses the stream, and it would be asked for again and again. */
  stop() {
    clearTimeout(retry);
    stopWatching?.();
    source?.close();
    source = null;
    set({ matches: {}, connected: false });
  },
}));

export default useLive;

/** A match from a list, brought up to date with what the stream has said since. */
export function withLive(match, live) {
  const state = live?.[match.id] || match.live;
  if (!state) return match;
  const score = state.home.score !== null && state.home.score !== undefined ? [state.home.score, state.away.score] : match.score;
  return { ...match, live: state, status: state.state, score };
}
