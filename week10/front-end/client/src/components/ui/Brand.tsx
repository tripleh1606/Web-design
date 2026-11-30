import { MessageCircle } from 'lucide-react';

export function Brand() {
  return (
    <div className="brand">
      <span className="brand-icon" aria-hidden="true"><MessageCircle size={22} strokeWidth={2.5} /></span>
      <span>FlowChat<span className="brand-period">.</span></span>
    </div>
  );
}
