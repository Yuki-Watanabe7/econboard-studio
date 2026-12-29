import type { ReactNode } from 'react';
import { Icon, type IconName } from './Icon';

export type SideTab = 'move' | 'property' | 'assets' | 'items' | 'trade' | 'news' | 'log';

const TABS: { id: SideTab; label: string; icon: IconName }[] = [
  { id: 'move', label: '移動先', icon: 'train' },
  { id: 'property', label: '物件', icon: 'building' },
  { id: 'assets', label: '資産', icon: 'chart' },
  { id: 'items', label: 'アイテム', icon: 'bag' },
  { id: 'trade', label: 'トレード', icon: 'exchange' },
  { id: 'news', label: '経済', icon: 'news' },
  { id: 'log', label: 'ログ', icon: 'clock' },
];

interface SidePanelProps {
  /** 開いているタブ。null なら閉じてタブの列だけを出す */
  activeTab: SideTab | null;
  onChange: (tab: SideTab | null) => void;
  /** タブに添える件数・注意の印 */
  badges: Partial<Record<SideTab, { text: string; alert?: boolean }>>;
  /** 出さないタブ(「移動先」は移動先を選んでいる間だけ出す) */
  hiddenTabs?: SideTab[];
  children: ReactNode;
}

/**
 * 移動先・物件(この駅の物件の購入)・資産(順位と保有物件)・アイテム・トレード・経済ニュース・ログを必要なときに開く右側のパネル。
 * 閉じている間は盤面を広く使い、タブの列だけを残す。
 */
export function SidePanel({
  activeTab,
  onChange,
  badges,
  hiddenTabs = [],
  children,
}: SidePanelProps) {
  const tabs = TABS.filter((t) => !hiddenTabs.includes(t.id));
  const active = tabs.find((t) => t.id === activeTab);
  return (
    <aside className={`side-panel ${active ? 'side-panel--open' : ''}`}>
      <nav className="side-rail" aria-label="パネル">
        {tabs.map((tab) => {
          const badge = badges[tab.id];
          const selected = tab.id === activeTab;
          return (
            <button
              key={tab.id}
              type="button"
              className={`side-rail-tab ${selected ? 'is-selected' : ''}`}
              aria-pressed={selected}
              onClick={() => onChange(selected ? null : tab.id)}
            >
              <Icon name={tab.icon} size={20} />
              <span className="side-rail-label">{tab.label}</span>
              {badge && (
                <span className={`side-rail-badge ${badge.alert ? 'side-rail-badge--alert' : ''}`}>
                  {badge.text}
                </span>
              )}
            </button>
          );
        })}
      </nav>
      {active && (
        <div className="side-sheet" role="region" aria-label={active.label}>
          <header className="side-sheet-head">
            <h2>
              <Icon name={active.icon} size={18} />
              {active.label}
            </h2>
            <button
              type="button"
              className="icon-button"
              onClick={() => onChange(null)}
              aria-label="パネルを閉じる"
            >
              <Icon name="close" />
            </button>
          </header>
          <div className="side-sheet-body">{children}</div>
        </div>
      )}
    </aside>
  );
}
