import { Send } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import type { RichComposerProps } from '../../types/chat';
import { cleanMessage, escapeHtml } from '../../core/messageContent';

export function RichComposer({ disabled, onSend }: RichComposerProps) {
  const [text, setText] = useState('');

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = text.trim();
    if (disabled || !value) return;
    const contentHtml = '<p>' + escapeHtml(value) + '</p>';
    if (!cleanMessage(contentHtml).hasText) return;
    onSend({ contentHtml, imageId: null });
    setText('');
  }

  return (
    <form className="composer" onSubmit={submit}>
      <input
        aria-label="Tin nhắn"
        placeholder="Nhập tin nhắn…"
        value={text}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && event.nativeEvent.isComposing) event.preventDefault();
        }}
        autoComplete="off"
        disabled={disabled}
      />
      <button className="button-primary send-button" type="submit" disabled={disabled || !text.trim()}>
        <span>Gửi</span><Send size={16} aria-hidden="true" />
      </button>
    </form>
  );
}
