import { useState } from 'react';
import { useTranslation } from 'react-i18next';

/** One of a few choices: a ruled control, or with `strip` a line of words that scrolls when there are many. */
export function Choice({ value, onChange, options, label, strip = false }) {
  return (
    <div className={strip ? 'strip' : 'seg'} role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={value === o.value} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Tabs({ value, onChange, options }) {
  return (
    <div className="tabs" role="tablist">
      {options.map((o) => (
        <button key={o.value} type="button" role="tab" aria-selected={value === o.value} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Select({ label, value, onChange, options, className = '' }) {
  return (
    <label className={`block min-w-0 ${className}`}>
      <span className="label">{label}</span>
      <select className="field mt-0.5" value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

export function Loading() {
  const { t } = useTranslation();
  return <p className="py-10 text-center text-sm text-muted">{t('app.loading')}</p>;
}

export function ErrorBox({ error, retry }) {
  const { t } = useTranslation();
  return (
    <div className="sheet my-6 p-6 text-center text-sm">
      <p className="text-muted">{error?.status ? error.message : t('app.error')}</p>
      {retry && (
        <button type="button" className="btn-ghost mt-3" onClick={retry}>
          {t('app.retry')}
        </button>
      )}
    </div>
  );
}

export function Empty({ children }) {
  return <p className="sheet px-4 py-8 text-center text-sm text-muted">{children}</p>;
}

/** A number with its name, one cell of a `.figures` row; `hint` sits under it. */
export function Stat({ label, value, hint, tone }) {
  return (
    <div className="min-w-0 bg-card px-3 py-2">
      <p className="label truncate">{label}</p>
      <p className={`num font-cond text-3xl font-bold leading-tight ${tone === 'good' ? 'text-good' : tone === 'bad' ? 'text-bad' : ''}`}>{value}</p>
      {hint && <p className="text-xs text-muted">{hint}</p>}
    </div>
  );
}

/** The crest, or for a team without one a small shield with its initials. */
export function TeamLogo({ team, size = 24 }) {
  const [broken, setBroken] = useState(false);
  const style = { width: size, height: size };
  if (team?.logo && !broken) {
    return <img src={team.logo} alt="" style={style} className="shrink-0 object-contain" loading="lazy" onError={() => setBroken(true)} />;
  }
  const initials = String(team?.name || '?')
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toLocaleUpperCase('tr-TR');
  return (
    <span
      style={{ ...style, fontSize: size * 0.42, paddingTop: size * 0.16, clipPath: 'polygon(0 0,100% 0,100% 62%,50% 100%,0 62%)' }}
      className="flex shrink-0 items-start justify-center bg-line font-cond font-bold leading-none text-ink"
    >
      {initials}
    </span>
  );
}
