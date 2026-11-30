import { Check, Clock3, ImageOff, RotateCcw } from 'lucide-react';
import { useMemo, useState } from 'react';
import { cleanMessage, imageSource } from '../../core/messageContent';
import type { Delivery } from '../../core/messageState';
import { Avatar } from '../ui/Avatar';

const timeFormatter = new Intl.DateTimeFormat('vi-VN', { hour: '2-digit', minute: '2-digit' });

function MessageImage({ source, onLoad }: { source: string; onLoad: () => void }) {
  const [broken, setBroken] = useState(false);

  if (broken) return <BrokenImage />;
  return <img className="message-image" src={source} alt="Ảnh đính kèm" onLoad={onLoad} onError={() => {
    setBroken(true);
    onLoad();
  }} />;
}

function BrokenImage() {
  return <span className="broken-image"><ImageOff size={17} aria-hidden="true" /> Ảnh không tải được</span>;
}

export function MessageItem({ name, html, time, imageUrl, mediaBase, delivery, canRetry, onRetry, onResize }: {
  name: string;
  html: string;
  time: string;
  imageUrl?: string | null;
  mediaBase: URL;
  delivery?: Delivery;
  canRetry: boolean;
  onRetry?: () => void;
  onResize: () => void;
}) {
  const safe = useMemo(() => cleanMessage(html), [html]);
  const source = imageUrl ? imageSource(imageUrl, mediaBase) : undefined;

  return (
    <article className={'message-row' + (delivery ? ' own-message' : '')}>
      <Avatar name={name} />
      <div className="message-body">
        <div className="message-meta">
          <span className="message-name">{name}</span>
          <time dateTime={time}>{timeFormatter.format(new Date(time))}</time>
        </div>
        <div className="message-bubble">
          {safe.hasText && <div className="message-html" dangerouslySetInnerHTML={{ __html: safe.html }} />}
          {!safe.hasText && !imageUrl && <span className="unavailable-content">Không có văn bản hiển thị.</span>}
          {source && <MessageImage key={source} source={source} onLoad={onResize} />}
          {imageUrl && !source && <BrokenImage />}
        </div>
        {delivery && (
          <div className={'message-delivery ' + delivery}>
            {delivery === 'sending' && <><Clock3 size={13} aria-hidden="true" /> Đang gửi</>}
            {delivery === 'sent' && <><Check size={14} aria-hidden="true" /> Đã gửi</>}
            {delivery === 'observed' && <><Check size={14} aria-hidden="true" /> Đã lưu trên máy chủ</>}
            {delivery === 'failed' && (
              <>
                Chưa xác nhận
                <button type="button" onClick={onRetry} disabled={!canRetry}
                  title={canRetry ? undefined : 'Có thể gửi lại khi kết nối với phòng này'}>
                  <RotateCcw size={13} aria-hidden="true" /> Gửi lại
                </button>
              </>
            )}
          </div>
        )}
      </div>
    </article>
  );
}
