import { create } from 'zustand';
import { api, setAuthLostHandler } from '../lib/api';

// Sign-in is the shared Quarc login (quarc-auth, behind /api/auth/); it sets an httpOnly cookie.
const saved = () => {
  try {
    return JSON.parse(localStorage.getItem('quarc_user') || 'null');
  } catch {
    return null;
  }
};

const remember = (user) => (user ? localStorage.setItem('quarc_user', JSON.stringify(user)) : localStorage.removeItem('quarc_user'));

const useAuthStore = create((set) => ({
  user: saved(),
  loading: true,

  async login(username, password) {
    const user = await api('/api/auth/login', { method: 'POST', body: { username, password } });
    remember(user);
    set({ user, loading: false });
  },

  async logout() {
    await api('/api/auth/logout', { method: 'POST' }).catch(() => {});
    remember(null);
    set({ user: null, loading: false });
  },

  async checkSession() {
    try {
      const user = await api('/api/auth/me', { signal: AbortSignal.timeout(5000) });
      remember(user);
      set({ user, loading: false });
    } catch (err) {
      // Only a clear "no" signs out: a server that cannot be reached (Tailscale off) leaves the last login in place.
      if (err.status === 401 || err.status === 403) {
        remember(null);
        set({ user: null, loading: false });
      } else set({ loading: false });
    }
  },
}));

setAuthLostHandler(() => useAuthStore.getState().checkSession());

export default useAuthStore;
