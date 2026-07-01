'use client';

export interface Attachment { name: string; size: number; type: string; }

const fmtSize = (b: number) => b < 1048576 ? (b / 1024).toFixed(0) + ' KB' : (b / 1048576).toFixed(1) + ' MB';

export default function FileUpload({ files, setFiles, color = '#005172' }: { files: Attachment[]; setFiles: (f: Attachment[] | ((prev: Attachment[]) => Attachment[])) => void; color?: string }) {
  return (
    <div className="form-group">
      <label className="form-label">Attachments</label>
      <input type="file" multiple className="form-input" style={{ padding: '4px 8px', fontSize: 11 }} onChange={e => {
        const picked = Array.from(e.target.files || []).map(f => ({ name: f.name, size: f.size, type: f.type }));
        setFiles(prev => [...prev, ...picked]);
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
