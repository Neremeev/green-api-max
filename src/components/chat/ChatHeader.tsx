import type { Contact } from '../../types';
import { contactPhoneLabel, contactTitle } from '../../utils/contacts';
import { Avatar } from '../Avatar';
import { SearchIcon } from '../icons';

interface Props {
  contact: Contact;
  onSearchOpen: () => void;
}

export function ChatHeader({ contact, onSearchOpen }: Props) {
  const phone = contact.name ? contactPhoneLabel(contact) : undefined;

  return (
    <div className="chat-window-header">
      <Avatar id={contact.chatId} size={36} iconSize={20} />
      <div className="chat-window-title">
        <span className="chat-window-name">{contactTitle(contact)}</span>
        {phone && <span className="chat-window-subtitle">{phone}</span>}
      </div>
      <button
        type="button"
        className="icon-btn"
        title="Поиск по сообщениям"
        onClick={onSearchOpen}
        aria-label="Поиск по сообщениям"
      >
        <SearchIcon size={20} />
      </button>
    </div>
  );
}
