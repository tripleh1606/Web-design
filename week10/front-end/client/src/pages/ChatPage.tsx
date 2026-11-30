import { Hash, TriangleAlert, X } from 'lucide-react';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { ChatHeader } from '../components/Chat/ChatHeader';
import { MessageList } from '../components/Chat/MessageList';
import { RichComposer } from '../components/Composer/RichComposer';
import { Sidebar } from '../components/Sidebar/Sidebar';
import { DisplayNameForm } from '../components/ui/DisplayNameForm';
import { cleanMessage } from '../core/messageContent';
import { useChat } from '../hooks/useChat';
import type { RichComposerProps } from '../types/chat';

const mobileQuery = '(max-width: 719px)';

function subscribeToViewport(listener: () => void) {
  const query = matchMedia(mobileQuery);
  query.addEventListener('change', listener);
  return () => query.removeEventListener('change', listener);
}

function isMobile() {
  return matchMedia(mobileQuery).matches;
}

export function ChatPage({ displayName, onRename, apiBase, websocket, mediaBase }: {
  displayName: string;
  onRename: (name: string) => void;
  apiBase: URL;
  websocket: URL;
  mediaBase: URL;
}) {
  const { state, session } = useChat(apiBase, websocket);
  const drawer = useRef<HTMLDialogElement>(null);
  const rename = useRef<HTMLDialogElement>(null);
  const [editing, setEditing] = useState(false);
  const [validationError, setValidationError] = useState('');
  const mobile = useSyncExternalStore(subscribeToViewport, isMobile);
  const room = state.rooms.find(({ id }) => id === state.roomId);

  useEffect(() => {
    if (editing) rename.current?.showModal();
  }, [editing]);

  const send: RichComposerProps['onSend'] = (payload) => {
    const safe = cleanMessage(payload.contentHtml);
    const imageId = payload.imageId?.trim() ? payload.imageId : null;
    if (!room || (!safe.hasText && !imageId)) {
      setValidationError('Hãy nhập tin nhắn trước khi gửi.');
      return;
    }
    setValidationError('');
    // The room comes from the rendered composer. Even if the socket has just
    // closed, send keeps the valid payload in that room for manual retry.
    session.send(room.id, displayName, { contentHtml: payload.contentHtml, imageId });
  };

  const sidebar = {
    state,
    displayName,
    onSelect: (id: string) => {
      setValidationError('');
      session.selectRoom(id);
      drawer.current?.close();
    },
    onRetry: () => { void session.loadRooms(); },
    onRename: () => {
      drawer.current?.close();
      setEditing(true);
    },
  };

  return (
    <div className="workspace">
      {!mobile && <aside className="desktop-sidebar"><Sidebar {...sidebar} /></aside>}
      <main className="conversation">
        <ChatHeader roomName={room?.name} status={state.status} onOpenRooms={() => drawer.current?.showModal()} />
        {(state.socketError || state.room.error) && (
          <div className="chat-alerts">
            {state.socketError && (
              <div className="chat-alert" role="status">
                <TriangleAlert size={18} aria-hidden="true" /><span>{state.socketError}</span>
                <button type="button" className="icon-button" aria-label="Đóng thông báo" onClick={session.dismissError}>
                  <X size={17} />
                </button>
              </div>
            )}
            {state.room.error && (
              <div className="chat-alert" role="status">
                <TriangleAlert size={18} aria-hidden="true" /><span>{state.room.error}</span>
                <button type="button" className="button-secondary" onClick={session.retrySync}>Thử đồng bộ lại</button>
              </div>
            )}
          </div>
        )}
        {room ? (
          <MessageList key={room.id} state={state} session={session} mediaBase={mediaBase} />
        ) : (
          <div className="empty-chat no-room">
            <span className="empty-icon"><Hash size={28} /></span>
            <h2>{state.roomsLoading ? 'Đang tải các phòng' : 'Chưa chọn phòng'}</h2>
            <p>{state.roomsError
              ? 'Thử tải lại danh sách phòng để tiếp tục.'
              : 'Chọn một phòng để xem lịch sử và trò chuyện.'}</p>
            <button type="button" className="button-secondary mobile-room-cta" onClick={() => drawer.current?.showModal()}>
              Xem phòng trò chuyện
            </button>
          </div>
        )}
        <footer className="composer-area">
          <div className="composer-inner">
            {validationError && <p className="form-error" role="alert">{validationError}</p>}
            <RichComposer key={room?.id} apiBase={apiBase} disabled={!state.canSend} onSend={send} />
            {!state.canSend && (
              <p className="composer-hint">{room ? 'Bạn có thể gửi tin nhắn khi kết nối lại.' : 'Chọn một phòng để gửi tin nhắn.'}</p>
            )}
          </div>
        </footer>
      </main>
      {mobile && (
        <dialog
          className="room-drawer"
          ref={drawer}
          aria-label="Danh sách phòng"
          onClick={(event) => { if (event.target === event.currentTarget) drawer.current?.close(); }}
        >
          <Sidebar {...sidebar} onClose={() => drawer.current?.close()} />
        </dialog>
      )}
      {editing && (
        <dialog
          className="rename-dialog"
          ref={rename}
          aria-labelledby="rename-title"
          onClose={() => setEditing(false)}
        >
          <div className="dialog-heading">
            <h2 id="rename-title">Đổi tên hiển thị</h2>
            <button type="button" className="icon-button" aria-label="Đóng hộp thoại" onClick={() => rename.current?.close()}>
              <X size={20} />
            </button>
          </div>
          <DisplayNameForm name={displayName} submitLabel="Lưu tên" autoFocus onSave={(name) => {
            onRename(name);
            rename.current?.close();
          }} />
        </dialog>
      )}
    </div>
  );
}
