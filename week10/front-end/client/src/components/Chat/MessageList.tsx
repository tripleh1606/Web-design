import { ArrowDown, MessageCircle } from 'lucide-react';
import { Fragment, useLayoutEffect, useRef, useState } from 'react';
import type { ChatSession, ChatSnapshot } from '../../core/ChatSession';
import { MessageItem } from './MessageItem';

const dateFormatter = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'full' });

export function MessageList({ state, session, mediaBase }: {
  state: ChatSnapshot;
  session: ChatSession;
  mediaBase: URL;
}) {
  const viewport = useRef<HTMLDivElement>(null);
  const nearBottom = useRef(true);
  const priorSend = useRef(state.sendVersion);
  const [showJump, setShowJump] = useState(false);
  const { confirmed, local, loading, error } = state.room;

  function scrollToBottom() {
    const element = viewport.current;
    if (element) element.scrollTop = element.scrollHeight;
  }

  function readScroll() {
    const element = viewport.current;
    if (!element) return;
    nearBottom.current = element.scrollHeight - element.scrollTop - element.clientHeight < 112;
    setShowJump(!nearBottom.current);
  }

  useLayoutEffect(() => {
    const sent = priorSend.current !== state.sendVersion;
    priorSend.current = state.sendVersion;
    if (sent || nearBottom.current) scrollToBottom();
  }, [confirmed, local, state.sendVersion]);

  const rows = [
    ...confirmed.map((message) => ({
      key: 'server:' + message.id, name: message.displayName, html: message.contentHtml,
      time: message.createdAt, imageUrl: message.imageUrl, delivery: session.delivery(message),
      retryId: undefined,
    })),
    ...local.map(({ event, createdAt, status }) => ({
      key: 'local:' + event.clientMessageId, name: event.displayName, html: event.contentHtml,
      time: createdAt, imageUrl: undefined, delivery: status, retryId: event.clientMessageId,
    })),
  ];

  return (
    <div className="message-region">
      <div className="message-viewport" ref={viewport} onScroll={readScroll}
        tabIndex={0} role="region" aria-label="Lịch sử tin nhắn">
        <div className="message-stream">
          {loading && rows.length === 0 && (
            <div className="message-skeletons" role="status" aria-label="Đang tải lịch sử">
              {[1, 2, 3].map((key) => <div key={key}><span /><i /></div>)}
            </div>
          )}
          {!loading && !error && rows.length === 0 && (
            <div className="empty-chat">
              <span className="empty-icon"><MessageCircle size={28} /></span>
              <h2>Bắt đầu cuộc trò chuyện</h2>
              <p>Hãy gửi tin nhắn đầu tiên cho phòng này.</p>
            </div>
          )}
          {rows.map(({ key, retryId, ...message }, index) => {
            const day = dateFormatter.format(new Date(message.time));
            const previous = rows[index - 1];
            const newDay = !previous || day !== dateFormatter.format(new Date(previous.time));
            return (
              <Fragment key={key}>
                {newDay && <div className="date-divider"><span>{day}</span></div>}
                <MessageItem
                  {...message}
                  mediaBase={mediaBase}
                  canRetry={state.canSend}
                  onRetry={retryId ? () => session.retry(retryId) : undefined}
                  onResize={() => { if (nearBottom.current) requestAnimationFrame(scrollToBottom); }}
                />
              </Fragment>
            );
          })}
        </div>
      </div>
      {showJump && (
        <button className="jump-button button-secondary" type="button" onClick={scrollToBottom}>
          <ArrowDown size={17} aria-hidden="true" /> Tin nhắn mới nhất
        </button>
      )}
    </div>
  );
}
