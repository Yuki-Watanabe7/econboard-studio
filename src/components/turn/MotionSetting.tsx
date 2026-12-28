import { Icon } from '../Icon';
import { MOTION_LEVELS, type MotionLevel } from './motion';

interface MotionSettingProps {
  level: MotionLevel;
  onChange: (level: MotionLevel) => void;
}

/** サイコロ・移動・手番の切り替えの演出の量(標準/短め/なし)を選ぶ */
export function MotionSetting({ level, onChange }: MotionSettingProps) {
  const current = MOTION_LEVELS.find((l) => l.id === level);
  return (
    <label className="motion-setting" title={current?.description}>
      <Icon name="dice" size={16} />
      <span className="motion-setting-label">演出</span>
      <select value={level} onChange={(e) => onChange(e.target.value as MotionLevel)}>
        {MOTION_LEVELS.map((l) => (
          <option key={l.id} value={l.id}>
            {l.label}
          </option>
        ))}
      </select>
    </label>
  );
}
