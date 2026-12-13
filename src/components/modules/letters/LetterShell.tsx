import type { ReactNode } from 'react';
import '../OfficialLetters.css';

export type LetterShellTab = { id: string; label: string; count?: number };

/**
 * Ocean Command page chrome shared by every Administration letters register,
 * so Outgoing / Incoming / FAC keep identical gutters and vertical rhythm.
 */
export default function LetterShell({ title, subtitle, tabs, activeTab, onTab, actions, children }: {
  title: string;
  subtitle?: string;
  tabs?: LetterShellTab[];
  activeTab?: string;
  onTab?: (id: string) => void;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return <div className="ol-oc">
    <div className="oc-sheet">
      <div className="oc-hd">
        <div className="oc-hd-tt">
          <h2 className="oc-hd-t">{title}</h2>
          {subtitle && <p className="oc-hd-s">{subtitle}</p>}
        </div>
        {actions && <div className="oc-hd-a">{actions}</div>}
      </div>

      {tabs && tabs.length > 0 && (
        <nav className="oc-tabs" aria-label="Letter sections">
          {tabs.map(t => (
            <button key={t.id} className={`oc-tab${t.id === activeTab ? ' on' : ''}`} aria-current={t.id === activeTab ? 'page' : undefined} onClick={() => onTab?.(t.id)}>
              <span>{t.label}</span>
              {typeof t.count === 'number' && t.count > 0 && <span className="oc-cnt">{t.count}</span>}
            </button>
          ))}
        </nav>
      )}

      {children}
    </div>
  </div>;
}
