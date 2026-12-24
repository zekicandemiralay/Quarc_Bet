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
    <div className="safe-top flex min-h-screen items-center justify-center px-4">
      <form onSubmit={submit} className="card w-full max-w-sm space-y-4 p-6">
        <div className="flex flex-col items-center gap-2 text-center">
          <img src="/icon.svg" alt="" className="h-16 w-16" />
          <h1 className="text-xl font-extrabold">Quarc Bet</h1>
          <p className="text-sm font-medium">{t('auth.title')}</p>
          <p className="text-xs text-muted">{t('auth.note')}</p>
        </div>
        <label className="block">
          <span className="label">{t('auth.username')}</span>
          <input className="field mt-1" autoComplete="username" autoCapitalize="none" autoFocus required value={username} onChange={(e) => setUsername(e.target.value)} />
        </label>
        <label className="block">
          <span className="label">{t('auth.password')}</span>
          <input className="field mt-1" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        {error && <p className="text-sm text-bad">{error}</p>}
        <button type="submit" className="btn-primary w-full" disabled={busy}>
          {busy ? t('auth.signingIn') : t('auth.signIn')}
        </button>
        <p className="flex justify-center gap-2 text-xs">
          {['tr', 'en'].map((code) => (
            <button key={code} type="button" className={lang === code ? 'font-bold' : 'text-muted'} onClick={() => setLang(code)}>
              {code === 'tr' ? 'Türkçe' : 'English'}
            </button>
          ))}
        </p>
      </form>
    </div>
  );
}
