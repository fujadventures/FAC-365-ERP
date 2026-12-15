'use client';

import { useState } from 'react';
import { parseCsv } from '@/components/modules/BankingCenter';

/*
 * The bank statement CSV picker from the old Import Statement form, as a
 * PageV2 custom field. It reads the file in the browser with the same parser
 * and keeps { fileName, lines } as JSON in the field's value.
 */

export interface StatementLine { date: string; description: string; debit: number; credit: number; balance: number; reference: string }
export function readStatementCsv(value?: string): { fileName: string; lines: StatementLine[] } {
  try {
    const v = JSON.parse(value || '{}');
    return { fileName: String(v.fileName || ''), lines: Array.isArray(v.lines) ? v.lines : [] };
  } catch { return { fileName: '', lines: [] }; }
}

const fc = (n: number) => (Number(n) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default function StatementCsvField({ id, value, set }: { id: string; value: string | undefined; set: (v: string) => void }) {
  const [note, setNote] = useState('');
  const { fileName, lines } = readStatementCsv(value);
  return (
    <div>
      <label className="drop" htmlFor={id}>
        <span>{fileName ? `${fileName} · ${lines.length} lines` : 'Choose the statement CSV file'}</span>
        <small>Columns: date, description, debit for withdrawals, credit for deposits, balance, reference</small>
        <input id={id} type="file" hidden accept=".csv,text/csv" onChange={async e => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (!f) return;
          const { lines: parsed, error } = parseCsv(await f.text());
          if (error) { setNote(error); set(''); return; }
          setNote(`Read ${parsed.length} lines from ${f.name}`);
          set(JSON.stringify({ fileName: f.name, lines: parsed }));
        }} />
      </label>
      {note && <small role="status" style={{ display: 'block', marginTop: 6 }}>{note}</small>}
      {lines.length > 0 && (
        <div style={{ maxHeight: 200, overflow: 'auto', marginTop: 8, fontSize: 12 }}>
          <table style={{ width: '100%' }}>
            <thead><tr><th style={{ textAlign: 'left' }}>Date</th><th style={{ textAlign: 'left' }}>Description</th><th style={{ textAlign: 'right' }}>Debit</th><th style={{ textAlign: 'right' }}>Credit</th></tr></thead>
            <tbody>
              {lines.slice(0, 50).map((l, i) => (
                <tr key={i}><td>{l.date}</td><td>{l.description}</td><td style={{ textAlign: 'right' }}>{l.debit ? fc(l.debit) : ''}</td><td style={{ textAlign: 'right' }}>{l.credit ? fc(l.credit) : ''}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
