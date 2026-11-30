import { Hash, PanelLeft } from 'lucide-react';
import type { ConnectionStatus } from '../../core/WebSocketClient';

const statusLabels: Record<ConnectionStatus, string> = {
  connected: 'Đã kết nối',
  connecting: 'Đang kết nối',
  reconnecting: 'Đang kết nối lại',
  disconnected: 'Mất kết nối',
};

export function ChatHeader({ roomName, status, onOpenRooms }: {
  roomName?: string;
  status: ConnectionStatus;
  onOpenRooms: () => void;
}) {
  return (
    <header className="chat-header">
      <button
        className="icon-button open-rooms"
        aria-label="Mở danh sách phòng"
        aria-haspopup="dialog"
        onClick={onOpenRooms}
      ><PanelLeft size={21} /></button>
      <span className="header-channel" aria-hidden="true"><Hash size={22} /></span>
      <h1 title={roomName}>{roomName ?? 'Trò chuyện'}</h1>
      <span className={'connection-badge ' + status} role="status">
        <span aria-hidden="true" />{statusLabels[status]}
      </span>
    </header>
  );
}
