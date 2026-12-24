import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import useData from '../lib/useData';
import useAuthStore from '../store/authStore';
import usePrefs from '../store/prefsStore';
import { checkForUpdate, currentVersion, installUpdate } from '../lib/update';
import { Chips } from '../components/ui';

function Section({ title, children }) {
  return (
    <section className="card space-y-2 p-4">
      <h2 className="text-sm font-bold">{title}</h2>
      {children}
    </section>
  );
}

const Row = ({ label, value }) => (
  <p className="flex justify-between gap-3 border-t border-line py-1.5 text-sm first:border-t-0">
    <span className="text-muted">{label}</span>
    <span className="num font-semibold">{value}</span>
  </p>
);

export default function Settings() {
  const { t } = useTranslation();
  const { user, logout } = useAuthStore();
  const { lang, setLang, theme, setTheme } = usePrefs();
  const status = useData('/api/status', { every: 30000 });
  const [version, setVersion] = useState(null);
  const [update, setUpdate] = useState(undefined);

  useEffect(() => {
    currentVersion().then(setVersion);
  }, []);

  const ago = (ms) => {
    if (!ms) return t('settings.loadingHistory');
    const minutes = Math.round((Date.now() - ms) / 60000);
    return minutes < 1 ? t('settings.justNow') : t('settings.ago', { n: minutes });
  };
  const s = status.data;

  return (
    <div className="mx-auto max-w-xl space-y-3">
      <h1 className="text-lg font-extrabold">{t('settings.title')}</h1>

      <Section title={t('settings.language')}>
        <Chips label={t('settings.language')} value={lang} onChange={setLang} options={[{ value: 'tr', label: 'Türkçe' }, { value: 'en', label: 'English' }]} />
      </Section>

      <Section title={t('settings.theme')}>
        <Chips label={t('settings.theme')} value={theme} onChange={setTheme} options={['system', 'light', 'dark'].map((v) => ({ value: v, label: t(`settings.${v}`) }))} />
      </Section>

      <Section title={t('settings.account')}>
        <p className="flex items-center justify-between text-sm">
          <b>{user?.username}</b>
          <button type="button" className="btn-ghost" onClick={logout}>
            {t('settings.signOut')}
          </button>
        </p>
      </Section>

      {s && (
        <Section title={t('settings.data')}>
          <div>
            <Row label={t('settings.bulletin')} value={ago(s.bulletinAt)} />
            <Row label={t('settings.fixtures')} value={ago(s.fixturesAt)} />
            <Row label={t('settings.matches')} value={s.matches} />
            <Row label={t('settings.followed')} value={s.followedTeams} />
            <Row label={t('settings.historyComplete')} value={s.historyComplete ? t('settings.yes') : t('settings.loadingHistory')} />
          </div>
        </Section>
      )}

      {version && (
        <Section title={t('settings.version', { v: version })}>
          {update ? (
            <button type="button" className="btn-primary" onClick={() => installUpdate(update)}>
              {t('settings.available', { v: update.latest })} — {t('settings.install')}
            </button>
          ) : (
            <p className="flex items-center gap-3">
              <button type="button" className="btn-ghost" onClick={() => checkForUpdate().then(setUpdate).catch(() => setUpdate(null))}>
                {t('settings.check')}
              </button>
              {update === null && <span className="text-sm text-muted">{t('settings.upToDate')}</span>}
            </p>
          )}
        </Section>
      )}

      <p className="px-1 text-xs text-muted">{t('settings.sources')}</p>
      <p className="px-1 text-xs text-muted">{t('settings.responsible')}</p>
    </div>
  );
}
