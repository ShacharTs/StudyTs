/**
 * The icon that says what a topic opens: a play triangle for the Step player, a page for the Canvas.
 * Its colour follows the accent chosen in Settings (see --kind-player / --kind-canvas) and it carries the
 * kind's name as its accessible label, so the meaning never depends on colour alone.
 */

import { useTopicKindLabel, topicKindEntry, type TopicKind } from './topicKinds';
import styles from '../designNext/ui/shared.module.css';

const TONE_CLASS = { canvas: styles.canvas, player: styles.player } as const;

interface TopicKindIconProps {
  kind: TopicKind;
  size?: number;
  /** Hides the icon from screen readers when its name is already written next to it. */
  decorative?: boolean;
}

export function TopicKindIcon({ kind, size = 16, decorative = false }: TopicKindIconProps) {
  const label = useTopicKindLabel(kind);
  const { Icon, tone } = topicKindEntry(kind);
  const className = TONE_CLASS[tone];
  const a11y = decorative ? { 'aria-hidden': true } : { role: 'img', 'aria-label': label, title: label };
  return (
    <span className={`${styles.icon} ${className}`} {...a11y}>
      <Icon size={size} aria-hidden="true" />
    </span>
  );
}
