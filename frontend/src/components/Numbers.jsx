// Averages and shares over the recent matches: one column per team.
import { useTranslation } from 'react-i18next';
import { percent } from '../lib/format';

// Points need one decimal, goals and corners two.
const text = (row, places) => (!row ? '–' : row.share ? percent(row.v) : row.v.toFixed(places));

export default function Numbers({ columns, sport }) {
  const { t } = useTranslation();
  // Every row one of the columns has, in the order the server sends them.
  const ids = [];
  for (const c of columns) for (const r of c.numbers.rows) if (!ids.includes(r.id)) ids.push(r.id);
  if (!ids.length) return null;
  const cell = (c, id) => {
    const row = c.numbers.rows.find((r) => r.id === id);
    // Said beside the number when it rests on fewer matches than the rest.
    return (
      <>
        {text(row, sport === 2 ? 1 : 2)}
        {row && row.n < c.numbers.matches && <span className="ml-1 text-[10px] font-normal text-muted">({row.n})</span>}
      </>
    );
  };
  return (
    <section className="sheet overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-line bg-raised text-xs">
            <th className="px-3 py-2 text-left font-medium text-muted">{t('numbers.what')}</th>
            {columns.map((c) => (
              <th key={c.title} className="max-w-0 px-2 py-2 text-right font-semibold" style={{ width: columns.length > 1 ? '27%' : '35%' }}>
                <span className="block truncate">{c.title}</span>
                <span className="block text-[10px] font-normal text-muted">{t('lines.matches', { count: c.numbers.matches })}</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="num font-cond text-base">
          {ids.map((id) => (
            <tr key={id} className="border-t border-line first:border-t-0">
              <td className="px-3 py-1 font-sans text-sm text-muted">{t(`numbers.${sport === 2 ? 'basketball' : 'football'}.${id}`)}</td>
              {columns.map((c) => (
                <td key={c.title} className="px-2 py-1 text-right font-bold">
                  {cell(c, id)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
