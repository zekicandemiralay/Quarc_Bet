import { percent } from '../lib/format';

/** How often it happened, marked like with a highlighter when that was often: 70% lightly, 80% fully. */
export default function Rate({ rate, title, plain = false }) {
  const mark = plain ? 'text-xl' : rate >= 0.8 ? 'bg-accent text-black' : rate >= 0.7 ? 'bg-accent/30' : '';
  return (
    <span className={`num block px-1 py-0.5 text-center font-cond text-base font-bold ${mark}`} title={title}>
      {percent(rate)}
    </span>
  );
}
