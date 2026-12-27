/** EconBoard のロゴマーク: 路線の分岐と金貨を組み合わせた独自の図案 */
export function BrandMark({ size = 34 }: { size?: number }) {
  return (
    <svg className="brand-mark" width={size} height={size} viewBox="0 0 40 40" aria-hidden="true">
      <rect x="1" y="1" width="38" height="38" rx="10" fill="#22305a" stroke="#f0b94a" />
      <path
        d="M7 29 C 14 29, 15 20, 21 20 S 28 11, 33 11"
        fill="none"
        stroke="#9fb4e8"
        strokeWidth="3.2"
        strokeLinecap="round"
      />
      <circle cx="7.5" cy="29" r="3.2" fill="#fff8ea" stroke="#22305a" strokeWidth="1.4" />
      <circle cx="21" cy="20" r="3.2" fill="#fff8ea" stroke="#22305a" strokeWidth="1.4" />
      <circle cx="30" cy="27" r="6.4" fill="#f0b94a" stroke="#22305a" strokeWidth="1.4" />
      <text x="30" y="30.3" textAnchor="middle" fontSize="9" fontWeight="800" fill="#3a2a05">
        G
      </text>
    </svg>
  );
}

/** ロゴマーク + 名称 */
export function BrandLockup({ subtitle }: { subtitle?: string }) {
  return (
    <div className="brand-lockup">
      <BrandMark />
      <div className="brand-text">
        <span className="brand-name">EconBoard</span>
        {subtitle && <span className="brand-subtitle">{subtitle}</span>}
      </div>
    </div>
  );
}
