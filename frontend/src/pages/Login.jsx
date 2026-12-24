import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import useAuthStore from '../store/authStore';
import usePrefs from '../store/prefsStore';

export default function Login() {
  const { t } = useTranslation();
  const login = useAuthStore((s) => s.login);
  const { lang, setLang } = usePrefs();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await login(username, password);
    } catch (err) {
      setError(err.status ? err.message : t('app.error'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="safe-top flex min-h-screen flex-col items-center justify-center bg-mast px-4">
      <h1 className="mb-5 flex items-center font-cond text-5xl font-bold uppercase tracking-tight text-white">
        Quarc<span className="ml-1.5 bg-accent px-1.5 leading-[3.25rem] text-black">Bet</span>
      </h1>
      <form onSubmit={submit} className="w-full max-w-sm space-y-3 bg-card p-5">
        <div>
          <p className="font-cond text-lg font-bold uppercase">{t('auth.title')}</p>
          <p className="text-xs text-muted">{t('auth.note')}</p>
        </div>
        <label className="block">
          <span className="label">{t('auth.username')}</span>
          <input className="field mt-0.5" autoComplete="username" autoCapitalize="none" autoFocus required value={username} onChange={(e) => setUsername(e.target.value)} />
        </label>
        <label className="block">
          <span className="label">{t('auth.password')}</span>
          <input className="field mt-0.5" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        {error && <p className="text-sm text-bad">{error}</p>}
        <button type="submit" className="btn-primary w-full" disabled={busy}>
          {busy ? t('auth.signingIn') : t('auth.signIn')}
        </button>
      </form>
      <p className="mt-4 flex gap-4 font-cond text-sm font-semibold uppercase">
        {['tr', 'en'].map((code) => (
          <button key={code} type="button" className={lang === code ? 'border-b-2 border-accent text-white' : 'border-b-2 border-transparent text-white/60'} onClick={() => setLang(code)}>
            {code === 'tr' ? 'Türkçe' : 'English'}
          </button>
        ))}
      </p>
    </div>
  );
}
