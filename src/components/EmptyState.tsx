import { ChatsIcon } from './icons';

interface Props {
  hint: string;
  actionLabel: string;
  onAction: () => void;
}

export function EmptyState({ hint, actionLabel, onAction }: Props) {
  return (
    <div className="empty-state">
      <div className="empty-icon" aria-hidden="true">
        <ChatsIcon size={30} />
      </div>
      <h2 className="empty-title">Мессенджер</h2>
      <p className="empty-hint">{hint}</p>
      <button type="button" className="btn btn-primary" onClick={onAction}>
        {actionLabel}
      </button>
    </div>
  );
}
