import type { CSSProperties } from 'react';
import { PersonIcon } from './icons';

interface Props {
  /** Идентификатор чата — по нему подбирается цвет, у каждого собеседника свой. */
  id: string;
  size?: number;
  iconSize?: number;
}

/** Устойчивый оттенок 0–359 для строки. */
function hueOf(id: string): number {
  let hash = 0;
  for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) % 360;
  return hash;
}

/** Аватар-заглушка: фотографии нет, поэтому цвет — как у заглушек в мессенджерах. */
export function Avatar({ id, size = 44, iconSize = 22 }: Props) {
  const hue = hueOf(id);
  const style: CSSProperties = {
    width: size,
    height: size,
    background: `linear-gradient(135deg, hsl(${hue} 88% 66%), hsl(${hue} 72% 46%))`,
  };

  return (
    <span className="avatar" style={style} aria-hidden="true">
      <PersonIcon size={iconSize} />
    </span>
  );
}
