import { Hash, Pencil, X } from 'lucide-react';
import type { ChatSnapshot } from '../../core/ChatSession';
import { Avatar } from '../ui/Avatar';
import { Brand } from '../ui/Brand';

export interface SidebarProps {
  state: ChatSnapshot;
  displayName: string;
  onSelect: (roomId: string) => void;
  onRetry: () => void;
  onRename: () => void;
  onClose?: () => void;
}

export function Sidebar({ state, displayName, onSelect, onRetry, onRename, onClose }: SidebarProps) {
  return (
    <div className="sidebar">
      <div className="sidebar-brand">
        <Brand />
        {onClose && (
          <button className="icon-button" aria-label="Đóng danh sách phòng" onClick={onClose} autoFocus>
            <X size={20} />
          </button>
        )}
      </div>
      <nav className="room-nav" aria-label="Phòng trò chuyện">
        <h2>Phòng trò chuyện</h2>
        {state.roomsLoading && (
          <div className="room-skeletons" role="status" aria-label="Đang tải phòng">
            <span /><span /><span />
          </div>
        )}
        {state.roomsError && (
          <div className="sidebar-error">
            <p role="status">{state.roomsError}</p>
            <button type="button" className="button-secondary" onClick={onRetry}>Thử lại</button>
          </div>
        )}
        {!state.roomsLoading && !state.roomsError && state.rooms.length === 0 && (
          <p className="room-placeholder">Chưa có phòng trò chuyện.</p>
        )}
        {state.rooms.length > 0 && (
          <ul className="room-list">
            {state.rooms.map((room) => (
              <li key={room.id}>
                <button
                  className="room-button"
                  aria-current={room.id === state.roomId ? 'true' : undefined}
                  onClick={() => onSelect(room.id)}
                >
                  <Hash size={18} aria-hidden="true" />
                  <span>{room.name}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </nav>
      <div className="sidebar-profile">
        <Avatar name={displayName} />
        <div className="profile-name">
          <span title={displayName}>{displayName}</span>
          <small>Tên hiển thị</small>
        </div>
        <button className="icon-button rename-button" aria-label="Đổi tên hiển thị" onClick={onRename}>
          <Pencil size={16} />
        </button>
      </div>
    </div>
  );
}
