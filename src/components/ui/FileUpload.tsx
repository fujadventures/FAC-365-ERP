'use client';

export interface Attachment { name: string; size: number; type: string; data?: string; }

const fmtSize = (b: number) => b < 1048576 ? (b / 1024).toFixed(0) + ' KB' : (b / 1048576).toFixed(1) + ' MB';

export default function FileUpload({ files, setFiles, color = '#005172' }: { files: Attachment[]; setFiles: (f: Attachment[] | ((prev: Attachment[]) => Attachment[])) => void; color?: string }) {
  return (
    <div className="form-group">
      <label className="form-label">Attachments ({files.length}/10)</label>
      <input type="file" multiple className="form-input" style={{ padding: '4px 8px', fontSize: 11 }} onChange={e => {
        const picked = Array.from(e.target.files || []);
        e.target.value = '';
        const MAX_SIZE = 1024 * 1024;
        const oversized = picked.filter(f => f.size > MAX_SIZE);
        if (oversized.length) { alert(`File too large: ${oversized.map(f => f.name).join(', ')}. Max size: 1 MB`); return; }
        if (files.length + picked.length > 10) { alert('Maximum 10 files allowed.'); return; }
        Promise.all(picked.map(f => new Promise<Attachment>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve({ name: f.name, size: f.size, type: f.type, data: reader.result as string });
          reader.onerror = reject;
          reader.readAsDataURL(f);
        }))).then(results => setFiles(prev => [...prev, ...results])).catch(() => {});
      }} />
      {files.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 6 }}>
          {files.map((file, i) => (
            <span key={i} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, background: `${color}10`, border: `1px solid ${color}30`, borderRadius: 4, padding: '2px 8px', fontSize: 10, color }}>
              <span>{file.name}</span>
              <span style={{ color: 'var(--muted)' }}>({fmtSize(file.size)})</span>
              <button type="button" style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#C53030', fontSize: 12, padding: 0, lineHeight: 1 }} onClick={() => setFiles(prev => prev.filter((_, j) => j !== i))}>&times;</button>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
