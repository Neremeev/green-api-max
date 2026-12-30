import { ChatsIcon, PersonIcon, SettingsIcon } from './icons';

interface Props {
  onOpenSettings: () => void;
}

/** Узкая колонка слева, как в web.max.ru: разделы и настройки. */
export function NavRail({ onOpenSettings }: Props) {
  return (
    <nav className="rail" aria-label="Разделы">
      <span className="rail-item rail-avatar" aria-hidden="true">
        <span className="avatar">
          <PersonIcon size={22} />
        </span>
      </span>

      <span className="rail-item active" aria-current="page">
        <ChatsIcon size={24} />
        <span className="rail-label">Чаты</span>
      </span>

      <button type="button" className="rail-item rail-bottom" onClick={onOpenSettings} title="Настройки">
        <SettingsIcon size={24} />
        <span className="rail-label">Настройки</span>
      </button>
    </nav>
  );
}
