import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { checkForUpdate, installUpdate } from '../lib/update';

// Asked once per start of the app; the answer is kept while moving between screens.
let asked = null;

export default function UpdateBanner() {
  const { t } = useTranslation();
  const [update, setUpdate] = useState(null);

  useEffect(() => {
    asked ||= new Promise((resolve) => setTimeout(resolve, 5000)).then(checkForUpdate).catch(() => null);
    let alive = true;
    asked.then((u) => alive && setUpdate(u));
    return () => {
      alive = false;
    };
  }, []);

  if (!update) return null;
  return (
    <div className="flex items-center justify-center gap-3 bg-brand px-4 py-1.5 text-center text-xs font-semibold text-black">
      <span>{t('settings.available', { v: update.latest })}</span>
      <button type="button" className="underline underline-offset-2" onClick={() => installUpdate(update)}>
        {t('settings.install')}
      </button>
      <button type="button" aria-label={t('app.close')} onClick={() => setUpdate(null)}>
        ✕
      </button>
    </div>
  );
}
