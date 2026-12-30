import type { Expression, Reaction } from '../results/reaction';

/** 車掌帽のスズメと、丸眼鏡のフクロウ。目とくちばしの位置をそろえて表情を共有する。 */
function Face({ expression }: { expression: Expression }) {
  const wide = expression === 'surprised' || expression === 'worried';
  return (
    <g fill="#202744">
      {expression === 'happy' ? (
        <path d="M15 34q4-9 9 0m12 0q4-9 9 0" fill="none" strokeWidth="3.6" />
      ) : expression === 'sad' ? (
        <path d="M15 32q5 5 9-1m12 0q4 6 9 1" fill="none" strokeWidth="3.6" />
      ) : (
        [20, 40].map((x) => (
          <g key={x}>
            <ellipse cx={x} cy="32" rx={wide ? 4.8 : 3.4} ry={wide ? 6 : 4.6} />
            <circle cx={x + 1} cy="30" r="1.4" fill="white" stroke="none" />
          </g>
        ))
      )}
      <path d="M24 38Q30 33 36 38L30 43Z" fill="#ffb537" stroke="#944726" strokeWidth="1.5" />
      {expression === 'happy' && <path d="M24 38Q30 53 36 38Z" fill="#983638" />}
      {expression === 'surprised' && <ellipse cx="30" cy="41" rx="4" ry="5" fill="#91383a" />}
      {expression === 'curious' && (
        <path
          d="M55 12a5 5 0 1 1 8 4q-3 2-3 5m0 6v.2"
          stroke="#beddff"
          strokeWidth="4"
          fill="none"
        />
      )}
      {expression === 'worried' && (
        <>
          <path d="M13 24l10-3m14 0 10 3" strokeWidth="3" />
          <path d="M55 19q-11 15 0 15t0-15" fill="#7adfff" stroke="#d5f8ff" />
        </>
      )}
    </g>
  );
}

export function Guide({ guide, expression }: Reaction) {
  const owl = guide === 'reporter';
  const feathers = owl ? '#47c1b8' : '#f5a449';
  const raised = expression === 'happy' || expression === 'surprised';
  return (
    <svg
      className="guide"
      data-guide={guide}
      data-expression={expression}
      viewBox="0 0 72 72"
      aria-hidden="true"
      fill={feathers}
      stroke="#202744"
      strokeWidth="2"
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      <g className="guide-pose">
        <path d="M11 47Q10 67 30 67T49 47" fill={owl ? '#277c8d' : '#375590'} />
        <path d={raised ? 'M14 56Q-2 48 3 36Q15 35 21 51Z' : 'M14 43Q0 54 7 62Q18 60 21 49Z'} />
        <path
          d={
            owl
              ? 'M7 34Q7 24 11 20L8 5L24 13Q30 11 36 13L52 5L49 20Q53 25 53 34C53 61 7 61 7 34Z'
              : 'M6 34C6 3 54 3 54 34C54 60 6 60 6 34Z'
          }
        />
        <path
          d="M30 26C18 10 2 37 16 45Q30 54 44 45C58 37 42 10 30 26Z"
          fill="#fff3d6"
          stroke="none"
        />
        {owl ? (
          <>
            <g stroke="#774826" strokeWidth="3" fill="none">
              <circle cx="20" cy="32" r="10" />
              <circle cx="40" cy="32" r="10" />
            </g>
            <path d="M11 27a10 10 0 0 1 18 0m2 0a10 10 0 0 1 18 0" stroke="#ffdc72" />
            <path d="M30 56l-9-4v10l9-4 9 4V52Z" fill="#ffd46a" />
          </>
        ) : (
          <>
            <path d="M11 21L7 11Q30-4 53 11L49 21Z" fill="#365593" />
            <path d="M11 17H49L46 21H14Z" fill="#ffda70" stroke="none" />
            <path d="M11 20Q30 29 49 20Z" fill="#26375e" />
            <circle cx="30" cy="12" r="4" fill="#ffda70" />
            <path d="M16 39h4m20 0h4" stroke="#ef8f67" strokeWidth="4" />
            <path d="M15 49Q27 56 44 49L32 57L21 65L22 56Z" fill="#ff6452" />
          </>
        )}
        <Face expression={expression} />
        {expression === 'happy' && (
          <path
            d="M59 7l2 6 5 2-5 2-2 6-2-6-5-2 5-2ZM5 22v6m-3-3h6"
            fill="#ffdb70"
            stroke="#ffdb70"
          />
        )}
      </g>
    </svg>
  );
}
