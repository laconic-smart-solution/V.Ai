import { createContext, useContext, type ReactNode } from 'react';

export interface ChatPreviewHandlers {
  onOpenFile?: (path: string) => void;
  onOpenLink?: (url: string) => void;
  /** The picture at a path a tool named, as a data: URL. */
  loadImage?: (path: string) => Promise<string>;
}

const ChatPreviewContext = createContext<ChatPreviewHandlers>({});

export function ChatPreviewProvider({
  onOpenFile,
  onOpenLink,
  loadImage,
  children,
}: ChatPreviewHandlers & { children: ReactNode }) {
  return (
    <ChatPreviewContext.Provider value={{ onOpenFile, onOpenLink, loadImage }}>
      {children}
    </ChatPreviewContext.Provider>
  );
}

export function useChatPreview(): ChatPreviewHandlers {
  return useContext(ChatPreviewContext);
}
