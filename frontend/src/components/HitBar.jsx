import { percent } from '../lib/format';

/** A rate as a number over a thin meter: one hue, the unfilled part a lighter step of it. */
export default function HitBar({ rate, title }) {
  return (
    <span className="flex flex-col items-end gap-1" title={title}>
      <span className="num text-xs font-bold">{percent(rate)}</span>
      <span className="h-1 w-full overflow-hidden rounded-full bg-over/15" aria-hidden="true">
        <span className="block h-full rounded-full bg-over" style={{ width: `${Math.round((rate || 0) * 100)}%` }} />
      </span>
    </span>
  );
}
