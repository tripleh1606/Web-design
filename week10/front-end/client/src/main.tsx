import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { readConfig } from './core/config';
import './styles/app.css';

const root = createRoot(document.getElementById('root')!);

try {
  const config = readConfig(window.location.origin, import.meta.env);
  root.render(<StrictMode><App config={config} /></StrictMode>);
} catch {
  root.render(
    <main className="welcome">
      <section className="config-error" role="alert">
        <h1>Cấu hình kết nối chưa hợp lệ</h1>
        <p>Kiểm tra các địa chỉ API, WebSocket và media trong cấu hình FlowChat.</p>
      </section>
    </main>,
  );
}
