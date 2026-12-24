import { create } from 'zustand';

// The coupon being put together. One bet per match, as on a real coupon: choosing another replaces it.
const load = () => {
  try {
    const legs = JSON.parse(localStorage.getItem('bet_slip') || '[]');
    const now = Date.now() / 1000;
    return legs.filter((l) => l.start > now);
  } catch {
    return [];
  }
};

const save = (legs) => {
  localStorage.setItem('bet_slip', JSON.stringify(legs));
  return { legs };
};

export const sameBet = (a, b) => a.matchId === b.matchId && a.key === b.key && String(a.sov ?? '') === String(b.sov ?? '') && a.outcome === b.outcome;

const useSlip = create((set) => ({
  legs: load(),
  open: false,
  setOpen: (open) => set({ open }),
  /** `leg`: matchId, start, home, away, key, sov, outcome, name, odd, mbc */
  toggle: (leg) =>
    set((s) => {
      const others = s.legs.filter((l) => l.matchId !== leg.matchId);
      const chosen = s.legs.find((l) => sameBet(l, leg));
      return save(chosen ? others : [...others, leg].slice(-20));
    }),
  remove: (matchId) => set((s) => save(s.legs.filter((l) => l.matchId !== matchId))),
  clear: () => set(save([])),
  /** Matches that have kicked off can no longer be played. */
  prune: () => set((s) => save(s.legs.filter((l) => l.start > Date.now() / 1000))),
}));

export default useSlip;
