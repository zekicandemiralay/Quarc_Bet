import { useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import useData from '../lib/useData';
import useLive, { withLive } from '../store/liveStore';
import FormTable from '../components/FormTable';
import MatchRow from '../components/MatchRow';
import Numbers from '../components/Numbers';
import usePrefs from '../store/prefsStore';
import { Chips, ErrorBox, Loading, TeamLogo } from '../components/ui';

export default function Team() {
  const { id } = useParams();
  const { t } = useTranslation();
  const live = useLive((s) => s.matches);
  const { last, setLast } = usePrefs();
  const { data, error, reload } = useData(`/api/teams/${id}?last=${last}`, { every: 120000 });

  if (error && !data) return <ErrorBox error={error} retry={reload} />;
  if (!data || String(data.team.id) !== String(id)) return <Loading />;

  return (
    <div className="space-y-3">
      <header className="card flex items-center gap-3 p-4">
        <TeamLogo team={data.team} size={48} />
        <div className="min-w-0">
          <h1 className="truncate text-lg font-extrabold">{data.team.name}</h1>
          <p className="text-xs text-muted">
            {data.team.sport === 2 ? t('sport.basketball') : t('sport.football')}
            {data.team.tracked && data.team.rank ? ` · ${data.team.rank}.` : ''}
          </p>
        </div>
      </header>
      {data.coming.length > 0 && (
        <section className="card divide-y divide-line overflow-hidden">
          {data.coming.map((m) => (
            <MatchRow key={m.id} match={withLive(m, live)} />
          ))}
        </section>
      )}
      {data.numbers.matches > 0 && (
        <>
          <span className="flex items-center gap-2">
            <span className="label">{t('match.lastN')}</span>
            <Chips label={t('match.lastN')} value={last} onChange={setLast} options={[5, 10, 15, 20].map((n) => ({ value: n, label: String(n) }))} />
          </span>
          <Numbers sport={data.team.sport} columns={[{ title: data.team.name, numbers: data.numbers }]} />
        </>
      )}
      <FormTable title={data.team.name} team={data.team} rows={data.history} sport={data.team.sport} />
    </div>
  );
}
