import { Paperclip, Send, X } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { RichComposerProps } from '../../types/chat';
import { escapeHtml } from '../../core/messageContent';
import { uploadImage } from '../../core/chatApi';

type Attachment = { file: File; preview: string } & (
  | { status: 'uploading' }
  | { status: 'ready'; imageId: string }
  | { status: 'failed'; error: string }
);

export function RichComposer({ apiBase, disabled, onSend }: RichComposerProps) {
  const [text, setText] = useState('');
  const [attachment, setAttachment] = useState<Attachment | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const activeUpload = useRef<AbortController | null>(null);
  const preview = attachment?.preview;
  const readyImageId = attachment?.status === 'ready' ? attachment.imageId : null;
  const canSend = !disabled && (!attachment || readyImageId !== null) && Boolean(text.trim() || readyImageId);

  useEffect(() => () => activeUpload.current?.abort(), []);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  async function startUpload(selection: Pick<Attachment, 'file' | 'preview'>) {
    activeUpload.current?.abort();
    if (selection.file.size > 5 * 1024 * 1024) {
      setAttachment({ ...selection, status: 'failed', error: 'Dung lượng ảnh tối đa là 5 MiB.' });
      return;
    }
    const request = new AbortController();
    activeUpload.current = request;
    setAttachment({ ...selection, status: 'uploading' });
    try {
      const imageId = await uploadImage(apiBase, selection.file, request.signal);
      if (!request.signal.aborted) setAttachment({ ...selection, status: 'ready', imageId });
    } catch (error) {
      if (request.signal.aborted) return;
      const detail = error instanceof Error && !(error instanceof DOMException) && !(error instanceof TypeError)
        ? error.message : 'Chưa tải được ảnh. Hãy thử lại.';
      setAttachment({ ...selection, status: 'failed', error: detail });
    } finally {
      if (activeUpload.current === request) activeUpload.current = null;
    }
  }

  function removeAttachment() {
    activeUpload.current?.abort();
    setAttachment(null);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSend) return;
    const value = text.trim();
    onSend({ contentHtml: value ? '<p>' + escapeHtml(value) + '</p>' : '', imageId: readyImageId });
    setText('');
    removeAttachment();
  }

  return (
    <>
      {attachment && (
        <div className="composer-attachment">
          <img src={attachment.preview} alt="" />
          <div className="composer-attachment-detail">
            <span title={attachment.file.name}>{attachment.file.name}</span>
            {attachment.status === 'uploading' && <small role="status">Đang tải ảnh…</small>}
            {attachment.status === 'failed' && <small className="form-error" role="alert">{attachment.error}</small>}
          </div>
          {attachment.status === 'failed' && attachment.file.size <= 5 * 1024 * 1024 && (
            <button className="button-secondary" type="button" onClick={() => void startUpload(attachment)}>Thử lại</button>
          )}
          <button className="icon-button" type="button" aria-label="Bỏ ảnh" onClick={removeAttachment}>
            <X size={18} aria-hidden="true" />
          </button>
        </div>
      )}
      <form className="composer" onSubmit={submit}>
        <input
          ref={picker}
          hidden
          type="file"
          accept="image/jpeg,image/png"
          onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = '';
            if (file) void startUpload({ file, preview: URL.createObjectURL(file) });
          }}
        />
        <button className="icon-button" type="button" aria-label="Đính kèm ảnh" disabled={disabled}
          onClick={() => picker.current?.click()}>
          <Paperclip size={19} aria-hidden="true" />
        </button>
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
        <button className="button-primary send-button" type="submit" disabled={!canSend}>
          <span>Gửi</span><Send size={16} aria-hidden="true" />
        </button>
      </form>
    </>
  );
}
