export interface Room {
  id: string;
  name: string;
}

export interface ChatMessage {
  id: number;
  roomId: string;
  clientMessageId: string;
  displayName: string;
  contentHtml: string;
  imageUrl?: string | null;
  createdAt: string;
}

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

export type ServerWsEvent =
  | {
      type: 'ack';
      clientMessageId: string;
      message: ChatMessage;
    }
  | {
      type: 'message:new';
      message: ChatMessage;
    }
  | {
      type: 'error';
      code: string;
      message: string;
    };

export interface RichComposerProps {
  apiBase: URL;
  disabled: boolean;
  onSend: (payload: {
    contentHtml: string;
    imageId?: string | null;
  }) => void;
}
