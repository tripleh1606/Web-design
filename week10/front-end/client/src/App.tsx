import { useState } from 'react';
import type { readConfig } from './core/config';
import { readSession, writeSession } from './core/sessionStorage';
import { ChatPage } from './pages/ChatPage';
import { WelcomePage } from './pages/WelcomePage';

export function App({ config }: { config: ReturnType<typeof readConfig> }) {
  const [name, setName] = useState(() => readSession('name').trim());

  function saveName(displayName: string) {
    writeSession('name', displayName);
    setName(displayName);
  }

  return name
    ? <ChatPage {...config} displayName={name} onRename={saveName} />
    : <WelcomePage onSave={saveName} />;
}
