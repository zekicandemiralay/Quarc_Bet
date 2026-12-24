import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { TeamLogo } from './ui';

export default function Standings({ table, highlight = [] }) {
  const { t } = useTranslation();
  const football = table.rows.some((r) => r.drawn !== null && r.drawn !== undefined);
  return (
    <div className="sheet overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="bg-raised font-cond text-xs uppercase text-muted">
            <th className="px-2 py-2 text-right">#</th>
            <th className="px-2 py-2 text-left">{t('table.team')}</th>
            <th className="px-1.5 py-2 text-right">{t('table.P')}</th>
            <th className="px-1.5 py-2 text-right">{t('table.W')}</th>
            {football && <th className="px-1.5 py-2 text-right">{t('table.D')}</th>}
            <th className="px-1.5 py-2 text-right">{t('table.L')}</th>
            <th className="px-1.5 py-2 text-right">{t('table.goals')}</th>
            <th className="px-2 py-2 text-right">{football ? t('table.points') : t('table.streak')}</th>
          </tr>
        </thead>
        <tbody className="num font-cond text-base">
          {table.rows.map((r) => (
            <tr key={r.teamId} className={`border-t border-line ${highlight.includes(r.teamId) ? 'bg-accent/25 font-bold' : ''}`}>
              <td className="px-2 py-1.5 text-right text-muted">{r.rank}</td>
              <td className="max-w-0 px-2 py-1.5" style={{ width: '50%' }}>
                <Link to={`/team/${r.teamId}`} className="flex items-center gap-2">
                  <TeamLogo team={{ name: r.name, logo: r.logo }} size={18} />
                  <span className="truncate font-sans text-sm">{r.name}</span>
                </Link>
              </td>
              <td className="px-1.5 py-1.5 text-right">{r.played}</td>
              <td className="px-1.5 py-1.5 text-right">{r.won}</td>
              {football && <td className="px-1.5 py-1.5 text-right">{r.drawn}</td>}
              <td className="px-1.5 py-1.5 text-right">{r.lost}</td>
              <td className="whitespace-nowrap px-1.5 py-1.5 text-right">
                {r.for}-{r.against}
              </td>
              <td className="px-2 py-1.5 text-right font-bold">{football ? r.points : (r.streak ?? '')}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
