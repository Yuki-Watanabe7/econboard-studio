import type { EventSignal } from '../results/results';

const marks: Record<EventSignal, string> = {
  up: 'M27 39V24m-6 6 6-6 6 6',
  down: 'M27 24v15m-6-6 6 6 6-6',
  flat: 'M20 29h14m-14 6h14',
  mixed: 'M22 38V25m-4 4 4-4 4 4m6-4v13m-4-4 4 4 4-4',
  pending: 'M22 28a5 5 0 1 1 8 4c-2 1-3 2-3 3m0 4v.1',
  miss: 'M21 26l12 12m0-12L21 38',
  held: 'M23 26v12m8-12v12',
};

/** 硬貨と街のシルエットに、変化の方向や判定状態を重ねる。意味は隣の見出しにも記す。 */
export function EventArt({ subject, signal }: { subject: 'cash' | 'market'; signal: EventSignal }) {
  return (
    <svg
      className="event-art"
      viewBox="0 0 48 48"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {subject === 'cash' ? (
        <g stroke="#ffd77c">
          <circle cx="17" cy="19" r="14" fill="#925421" />
          <circle cx="17" cy="17" r="13" fill="#ffca58" />
          <path stroke="#93561d" d="M21 12a7 7 0 1 0 2 9v-4h-6" />
        </g>
      ) : (
        <g stroke="#c4d7ff" fill="#344f83">
          <path d="M4 34V16h10V7h12v13h13v14Z" />
          <path d="M9 21v2m0 5v1m10-17h2m-2 5h2M31 14l5-5m-5 0h5v5" />
        </g>
      )}
      <circle cx="28" cy="32" r="14" fill="var(--ink-850)" />
      <path d={marks[signal]} strokeWidth="3.2" />
    </svg>
  );
}
