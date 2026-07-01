'use client';

import { INTEGRATIONS } from '@/data/it';
import CalendarView from '@/components/ui/CalendarView';

const num = (n: number) => n.toLocaleString();

const statusColor = (s: string) =>
  s === 'Synced' ? '#1A6B4A' : s === 'Warning' ? '#A85622' : '#C53030';

export default function Oracle() {
  const totalRecords = INTEGRATIONS.reduce((s, i) => s + i.records, 0);
  const syncedCount = INTEGRATIONS.filter(i => i.status === 'Synced').length;
  const warningCount = INTEGRATIONS.filter(i => i.status === 'Warning').length;

  return (
    <div>
      {/* Banner */}
      <div className="oracle-banner">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 16 }}>
          <div>
            <div style={{ fontSize: 22, fontWeight: 700, marginBottom: 4 }}>Oracle ERP — Connected</div>
            <div style={{ fontSize: 14, opacity: 0.85 }}>Real-time sync across all modules · Last full sync: Today 09:14 AM</div>
          </div>
          <div style={{ display: 'flex', gap: 24, alignItems: 'center' }}>
            <div style={{ textAlign: 'center' }}>
              <div style={{ fontSize: 24, fontWeight: 700 }}>{num(totalRecords)}</div>
              <div style={{ fontSize: 12, opacity: 0.8 }}>Total Records</div>
            </div>
            <div style={{ textAlign: 'center' }}>
              <div style={{ fontSize: 24, fontWeight: 700 }}>{syncedCount}/{INTEGRATIONS.length}</div>
              <div style={{ fontSize: 12, opacity: 0.8 }}>Modules Synced</div>
            </div>
            <div style={{ textAlign: 'center' }}>
              <div style={{ fontSize: 24, fontWeight: 700, color: warningCount > 0 ? '#FBBF24' : '#86EFAC' }}>{warningCount}</div>
              <div style={{ fontSize: 12, opacity: 0.8 }}>Warnings</div>
            </div>
            <button
              className="btn-primary"
              style={{ background: '#fff', color: '#003A52', fontWeight: 700 }}
              onClick={() => alert('Sync initiated')}
            >
               Sync All
            </button>
          </div>
        </div>
      </div>

      {/* Integration Tiles */}
      <div className="section-label" style={{ marginBottom: 14 }}>Module Integrations</div>
      <div className="oracle-grid">
        {INTEGRATIONS.map(integ => (
          <div className="oracle-tile" key={integ.module}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 12 }}>
              <div className="oracle-icon">{integ.icon}</div>
              <span className="badge" style={{ background: statusColor(integ.status), color: '#fff', fontSize: 11 }}>{integ.status}</span>
            </div>
            <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 4 }}>{integ.module}</div>
            <div style={{ fontSize: 12, color: '#888', marginBottom: 8 }}>Last sync: {integ.lastSync}</div>
            <div style={{ fontSize: 20, fontWeight: 700 }}>{num(integ.records)}</div>
            <div style={{ fontSize: 11, color: '#888' }}>records synced</div>
          </div>
        ))}
      </div>

      {/* System Status */}
      <div className="card" style={{ marginTop: 28 }}>
        <div className="card-title" style={{ marginBottom: 12 }}>System Status</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 16, fontSize: 13 }}>
          <div>
            <div style={{ color: '#888', marginBottom: 4 }}>Last Full Sync</div>
            <div style={{ fontWeight: 600 }}>Today, 09:14 AM</div>
          </div>
          <div>
            <div style={{ color: '#888', marginBottom: 4 }}>Oracle Version</div>
            <div style={{ fontWeight: 600 }}>Oracle Fusion Cloud 23D</div>
          </div>
          <div>
            <div style={{ color: '#888', marginBottom: 4 }}>Connection</div>
            <div style={{ fontWeight: 600, color: '#1A6B4A' }}>● Secure (TLS 1.3)</div>
          </div>
          <div>
            <div style={{ color: '#888', marginBottom: 4 }}>Sync Mode</div>
            <div style={{ fontWeight: 600 }}>Auto — Every 15 min</div>
          </div>
          <div>
            <div style={{ color: '#888', marginBottom: 4 }}>API Status</div>
            <div style={{ fontWeight: 600, color: '#1A6B4A' }}>● Operational</div>
          </div>
          <div>
            <div style={{ color: '#888', marginBottom: 4 }}>Sync Errors (24h)</div>
            <div style={{ fontWeight: 600 }}>0</div>
          </div>
        </div>
      </div>

      <div style={{ marginTop: 24 }}>
        <CalendarView moduleName="Oracle ERP" lsKey="oracle_calendar" eventTypes={[
          { type: 'Sync', color: '#1A6B4A', icon: '' },
          { type: 'Update', color: '#005172', icon: '' },
          { type: 'Audit', color: '#A85622', icon: '' },
          { type: 'Maintenance', color: '#EA580C', icon: '' },
          { type: 'Report', color: '#6366F1', icon: '' },
        ]} />
      </div>
    </div>
  );
}
