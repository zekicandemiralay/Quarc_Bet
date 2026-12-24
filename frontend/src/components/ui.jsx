import { useState } from 'react';
import { useTranslation } from 'react-i18next';

export function Chips({ value, onChange, options, label }) {
  return (
    <div className="scroller" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={value === o.value} className={value === o.value ? 'chip-on' : 'chip'} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Tabs({ value, onChange, options }) {
  return (
    <div className="scroller border-b border-line" role="tablist">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="tab"
          aria-selected={value === o.value}
          onClick={() => onChange(o.value)}
          className={`-mb-px shrink-0 border-b-2 px-3 py-2 text-sm font-semibold transition ${
            value === o.value ? 'border-brand text-ink' : 'border-transparent text-muted hover:text-ink'
          }`}
        >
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
      <select className="field mt-1" value={value} onChange={(e) => onChange(e.target.value)}>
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
    <div className="card mx-auto my-6 max-w-md p-4 text-center text-sm">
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
  return <p className="card px-4 py-8 text-center text-sm text-muted">{children}</p>;
}

/** A number with its name; `hint` sits under it. */
export function Stat({ label, value, hint, tone }) {
  return (
    <div className="card min-w-0 px-3 py-2.5">
      <p className="label truncate">{label}</p>
      <p className={`mt-0.5 text-xl font-semibold ${tone === 'good' ? 'text-good' : tone === 'bad' ? 'text-bad' : ''}`}>{value}</p>
      {hint && <p className="mt-0.5 text-xs text-muted">{hint}</p>}
    </div>
  );
}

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
    <span style={{ ...style, fontSize: size * 0.38 }} className="flex shrink-0 items-center justify-center rounded-full bg-raised font-bold text-muted">
      {initials}
    </span>
  );
}
