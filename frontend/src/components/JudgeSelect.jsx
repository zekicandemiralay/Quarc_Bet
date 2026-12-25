import { useTranslation } from 'react-i18next';
import usePrefs from '../store/prefsStore';
import { bookName } from '../lib/format';
import { Select } from './ui';

/** Which bookmaker's odds say whether iddaa's is worth taking. Kept on the device, used by every screen. */
export default function JudgeSelect({ judges = [], className }) {
  const { t } = useTranslation();
  const { judge, setJudge } = usePrefs();
  // With no European prices there is nothing to choose.
  if (!judges.length && !judge) return null;
  const options = [{ value: '', label: t('judge.draftkings') }, ...judges.map((j) => ({ value: j.id, label: bookName(j.name) }))];
  // A choice there are no prices for just now stays visible.
  if (judge && !judges.some((j) => j.id === judge)) options.push({ value: judge, label: judge });
  return (
    <div className={className}>
      <Select label={t('judge.label')} value={judge} onChange={setJudge} options={options} />
      {judge && <p className="mt-1 text-xs text-muted">{t('judge.help')}</p>}
    </div>
  );
}
