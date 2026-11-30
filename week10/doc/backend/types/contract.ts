export interface Room {
  id: string;
  name: string;
}

export interface ChatMessage {
  id: number;                 // ID tự tăng do Server DB cấp (dùng để sắp xếp & cursor)
  roomId: string;
  clientMessageId: string;    // UUID do Client sinh để khớp ack và chống trùng
  displayName: string;
  contentHtml: string;        // Untrusted raw HTML; server does not sanitize
  imageUrl: string | null;    // URL do server sinh khi ảnh đã gắn vào tin nhắn
  createdAt: string;          // ISO string giờ server
}

// Client gửi lên Server qua WebSocket
export type ClientWsEvent =
  | { type: 'room:join'; roomId: string }
  | { type: 'room:leave'; roomId: string }
  | {
      type: 'message:send';
      roomId: string;
      clientMessageId: string;
      displayName: string;
      contentHtml: string;
      imageId?: string | null;
    };

// Server gửi về Client qua WebSocket
export type ServerWsEvent =
  | { type: 'room:joined'; roomId: string }
  | { type: 'room:left'; roomId: string }
  | { type: 'ack'; clientMessageId: string; message: ChatMessage }
  | { type: 'message:new'; message: ChatMessage }
  | { type: 'error'; code: string; message: string; clientMessageId?: string };

// Props chuẩn của hộp đen RichComposer (Người 4 sẽ thay ruột sau)
export interface RichComposerProps {
  apiBase: URL;
  disabled: boolean;
  onSend: (payload: { contentHtml: string; imageId?: string | null }) => void;
}
