import { MessageCircle } from 'lucide-react';
import { Brand } from '../components/ui/Brand';
import { DisplayNameForm } from '../components/ui/DisplayNameForm';

export function WelcomePage({ onSave }: { onSave: (name: string) => void }) {
  return (
    <main className="welcome">
      <div className="welcome-card">
        <div className="welcome-main">
          <Brand />
          <section className="welcome-form">
            <h1>Chào mừng đến với FlowChat<span>.</span></h1>
            <p>Chọn tên hiển thị để vào không gian trò chuyện theo phòng trong thời gian thực.</p>
            <DisplayNameForm onSave={onSave} submitLabel="Bắt đầu trò chuyện" />
          </section>
        </div>
        <div className="welcome-art" aria-hidden="true">
          <div className="art-grid" />
          <div className="art-orbit art-orbit-outer" />
          <div className="art-orbit art-orbit-inner" />
          <div className="art-bubble art-bubble-small"><i /><i /><i /></div>
          <div className="art-bubble art-bubble-main"><MessageCircle size={84} strokeWidth={1.45} /></div>
          <div className="art-bubble art-bubble-outline"><i /><i /></div>
        </div>
      </div>
    </main>
  );
}
