'use client';
import { useState, useRef } from 'react';
import { useERP } from '@/context/ERPContext';
import type { SharedFile } from '@/types';

const uid = () => Math.random().toString(36).slice(2, 8).toUpperCase();

export default function FileUploadDialog({ onClose }: { onClose: () => void }) {
  const { uploadFile, deleteSharedFile, sharedFiles, currentUser } = useERP();
  const [uploading, setUploading] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [viewFile, setViewFile] = useState<SharedFile | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const handleFiles = async (files: FileList) => {
    setUploading(true);
    for (const file of Array.from(files)) {
      try { await uploadFile(file); } catch (e) { console.error('Upload failed:', file.name, e); }
    }
    setUploading(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    if (e.dataTransfer.files.length) handleFiles(e.dataTransfer.files);
  };

  const formatSize = (bytes: number) => {
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(0) + ' KB';
    return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
  };

  const fileIcon = (f: SharedFile) => {
    if (f.category === 'excel') return '';
    if (f.category === 'pdf') return '';
    if (f.category === 'image') return '';
    return '';
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" style={{ maxWidth: 700, width: '90vw', maxHeight: '85vh', overflow: 'hidden', display: 'flex', flexDirection: 'column' }} onClick={e => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={{ width: 36, height: 36, borderRadius: 10, background: 'linear-gradient(135deg,#005172,#6366F1)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 18, color: '#fff' }}></div>
            <div>
              <div style={{ fontSize: 15, fontWeight: 700 }}>Shared Files</div>
              <div style={{ fontSize: 10, color: 'var(--text-sub)' }}>Upload Excel, PDF, or images — visible to all employees</div>
            </div>
          </div>
          <button className="btn-sm" style={{ background: 'transparent', border: 'none', fontSize: 20, cursor: 'pointer', color: 'var(--text-sub)' }} onClick={onClose}>✕</button>
        </div>

        {/* Drop zone */}
        <div onDragOver={e => { e.preventDefault(); setDragOver(true); }} onDragLeave={() => setDragOver(false)} onDrop={handleDrop}
          style={{ border: `2px dashed ${dragOver ? '#005172' : 'var(--border)'}`, borderRadius: 12, padding: 24, textAlign: 'center', cursor: 'pointer', background: dragOver ? 'rgba(0,81,114,0.05)' : 'var(--input-bg)', transition: 'all .2s', marginBottom: 14 }}
          onClick={() => inputRef.current?.click()}>
          <input ref={inputRef} type="file" multiple accept=".xlsx,.xls,.csv,.pdf,.png,.jpg,.jpeg,.gif,.svg" style={{ display: 'none' }} onChange={e => e.target.files && handleFiles(e.target.files)} />
          <div style={{ fontSize: 32, marginBottom: 6 }}>{uploading ? '' : ''}</div>
          <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-main)' }}>{uploading ? 'Uploading...' : 'Drop files here or click to browse'}</div>
          <div style={{ fontSize: 10, color: 'var(--text-sub)', marginTop: 4 }}>Supports Excel (.xlsx, .csv), PDF, Images (PNG, JPG, GIF, SVG)</div>
        </div>

        {/* Files list */}
        <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 6 }}>
          {sharedFiles.length === 0 && <div style={{ textAlign: 'center', padding: 24, fontSize: 11, color: 'var(--text-sub)' }}>No files uploaded yet</div>}
          {sharedFiles.map(f => (
            <div key={f.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 12px', background: 'var(--card)', border: '1px solid var(--card-border)', borderRadius: 8 }}>
              <div style={{ width: 28, height: 28, borderRadius: 6, background: f.category === 'excel' ? '#1A6B4A18' : f.category === 'pdf' ? '#C5303018' : f.category === 'image' ? '#6366F118' : '#6B728018', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 14 }}>{fileIcon(f)}</div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-main)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{f.name}</div>
                <div style={{ fontSize: 9, color: 'var(--text-sub)' }}>{formatSize(f.size)} · by {f.uploadedBy} · {new Date(f.uploadedAt).toLocaleDateString()}</div>
              </div>
              <div style={{ display: 'flex', gap: 4 }}>
                {f.parsedData && f.parsedData.length > 0 && (
                  <span className="badge" style={{ background: '#1A6B4A', color: '#fff', fontSize: 8 }}>{f.parsedData.length} rows</span>
                )}
                <button className="btn-sm" style={{ fontSize: 10, padding: '4px 8px' }} onClick={() => setViewFile(viewFile?.id === f.id ? null : f)}></button>
                <button className="btn-sm" style={{ fontSize: 10, padding: '4px 8px', color: '#C53030' }} onClick={() => { if (confirm('Delete ' + f.name + '?')) deleteSharedFile(f.id); }}></button>
              </div>
            </div>
          ))}
        </div>

        {/* File preview */}
        {viewFile && (
          <div style={{ marginTop: 12, borderTop: '1px solid var(--border)', paddingTop: 12, maxHeight: 300, overflow: 'auto' }}>
            <div style={{ fontSize: 11, fontWeight: 700, marginBottom: 8 }}> {viewFile.name}</div>
            {viewFile.category === 'image' && <img src={viewFile.dataUrl} alt={viewFile.name} style={{ maxWidth: '100%', maxHeight: 250, borderRadius: 8 }} />}
            {viewFile.category === 'pdf' && <iframe src={viewFile.dataUrl} style={{ width: '100%', height: 250, borderRadius: 8, border: '1px solid var(--border)' }} title={viewFile.name} />}
            {viewFile.category === 'excel' && viewFile.parsedData && (
              <div style={{ overflowX: 'auto', fontSize: 10 }}>
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <thead>
                    <tr>{Object.keys(viewFile.parsedData[0] || {}).map(k => <th key={k} style={{ padding: '4px 8px', background: '#005172', color: '#fff', textAlign: 'left', whiteSpace: 'nowrap', fontSize: 9 }}>{k}</th>)}</tr>
                  </thead>
                  <tbody>
                    {viewFile.parsedData.slice(0, 50).map((row, i) => (
                      <tr key={i} style={{ background: i % 2 === 0 ? 'transparent' : 'var(--input-bg)' }}>
                        {Object.values(row).map((v: any, j) => <td key={j} style={{ padding: '3px 8px', borderBottom: '1px solid var(--border)', whiteSpace: 'nowrap' }}>{v ?? ''}</td>)}
                      </tr>
                    ))}
                  </tbody>
                </table>
                {viewFile.parsedData.length > 50 && <div style={{ textAlign: 'center', padding: 8, fontSize: 10, color: 'var(--text-sub)' }}>Showing 50 of {viewFile.parsedData.length} rows</div>}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
