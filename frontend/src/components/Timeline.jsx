import { useTranslation } from 'react-i18next';

function Icon({ type }) {
  const { t } = useTranslation();
  if (type === 'goal') return <span aria-label={t('timeline.goal')} className="inline-block h-3 w-3 shrink-0 rounded-full border-[3px] border-ink" />;
  return <span aria-label={t(`timeline.${type}`)} className={`inline-block h-3.5 w-2.5 shrink-0 ${type === 'red' ? 'bg-bad' : 'bg-[#f2b705]'}`} />;
}

function Events({ events }) {
  const { t } = useTranslation();
  if (!events.length) return <p className="py-3 text-center text-sm text-muted">{t('timeline.none')}</p>;
  return (
    <ul className="space-y-1.5">
      {events.map((e, i) => (
        <li key={i} className={`flex items-center gap-2 text-sm ${e.side === 'h' ? '' : 'flex-row-reverse text-right'}`}>
          <span className="num w-10 shrink-0 text-center text-xs font-semibold text-muted">
            {e.minute ?? ''}
            {e.stoppage ? `+${e.stoppage}` : ''}'
          </span>
          <Icon type={e.type} />
          <span className="min-w-0 truncate">
            {e.player || t(`timeline.${e.type}`)}
            {e.own && <span className="text-muted"> ({t('timeline.own')})</span>}
            {e.penalty && <span className="text-muted"> ({t('timeline.penalty')})</span>}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** Two numbers facing each other, with their shares as thin bars. */
function Compare({ label, home, away, suffix = '' }) {
  if (home === null || home === undefined || away === null || away === undefined) return null;
  const total = home + away || 1;
  return (
    <li>
      <p className="num flex justify-between text-sm">
        <b>{home}{suffix}</b>
        <span className="text-xs text-muted">{label}</span>
        <b>{away}{suffix}</b>
      </p>
      <p className="mt-1 flex gap-0.5" aria-hidden="true">
        <span className="flex h-1.5 flex-1 justify-end bg-raised">
          <span className="block h-full bg-over" style={{ width: `${(home / total) * 100}%` }} />
        </span>
        <span className="flex h-1.5 flex-1 bg-raised">
          <span className="block h-full bg-under" style={{ width: `${(away / total) * 100}%` }} />
        </span>
      </p>
    </li>
  );
}

export default function Timeline({ match, live }) {
  const { t } = useTranslation();
  const stats = match.stats || {};
  const of = (key, stored) => [live?.home?.[key] ?? stats[stored[0]] ?? null, live?.away?.[key] ?? stats[stored[1]] ?? null];
  const rows = [
    ['possession', of('possession', ['possH', 'possA']), '%'],
    ['shots', of('shots', ['shotsH', 'shotsA'])],
    ['onTarget', of('onTarget', ['sotH', 'sotA'])],
    ['corners', of('corners', ['ch', 'ca'])],
    ['yellowCards', of('yellow', ['yh', 'ya'])],
    ['redCards', of('red', ['rh', 'ra'])],
  ].filter(([, [h, a]]) => h !== null && a !== null);

  return (
    <div className="grid gap-3 lg:grid-cols-2 lg:items-start">
      <section className="sheet">
        <h3 className="bar">{t('timeline.events')}</h3>
        <div className="p-3">
          <Events events={match.timeline || []} />
        </div>
      </section>
      {rows.length > 0 && (
        <section className="sheet">
          <h3 className="bar">{t('timeline.stats')}</h3>
          <ul className="space-y-3 p-3">
            {rows.map(([key, [h, a], suffix]) => (
              <Compare key={key} label={t(`timeline.${key}`)} home={h} away={a} suffix={suffix} />
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
