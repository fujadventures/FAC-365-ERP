'use client';

/* The record drawer shared by the Assets screens. Same structure as the
   approved design: reference, title, status pill, workflow steps, four tabs
   (Details, Documents, History, Comments), and the page's action footer. */

import { useEffect, useState, type ReactNode } from 'react';
import { Download, FileText, Image as ImageIcon } from 'lucide-react';
import { AssetDrawer } from './AssetShell';

export interface DetailRow {
  label: string;
  value: ReactNode;
  /** Renders as a full-width section heading before the row. */
  section?: string;
}

export interface DocumentRow {
  name: string;
  meta?: string;
  data?: string;
  type?: string;
}

export interface HistoryRow {
  title: string;
  meta: string;
}

export interface CommentRow {
  id: string;
  author: string;
  text: string;
  createdAt: string;
}

interface Props {
  open: boolean;
  onClose: () => void;
  reference: string;
  title: string;
  pill: ReactNode;
  flow: string[];
  status: string;
  rejected?: boolean;
  details: DetailRow[];
  documents: DocumentRow[];
  history: HistoryRow[];
  comments: CommentRow[];
  onComment?: (text: string) => Promise<void> | void;
  onUpload?: (files: FileList) => Promise<void> | void;
  actions?: ReactNode;
}

const escapeHtml = (value: unknown) => String(value ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] as string));

const fmtDateTime = (value: string) => {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
};

export default function AssetRecordDrawer({
  open, onClose, reference, title, pill, flow, status, rejected, details, documents, history, comments, onComment, onUpload, actions,
}: Props) {
  const [tab, setTab] = useState<'d' | 'f' | 'h' | 'c'>('d');
  const [draft, setDraft] = useState('');
  const [posting, setPosting] = useState(false);

  useEffect(() => { if (open) { setTab('d'); setDraft(''); } }, [open, reference]);

  const last = flow.length - 1;
  const at = flow.findIndex(step => step.toLowerCase() === status.toLowerCase());
  const allDone = at === last && at >= 0;

  return (
    <AssetDrawer open={open} onClose={onClose} label={`${title} record`}>
      <header>
        <div>
          <small>{reference}</small>
          <h2>{title}</h2>
          <div>{pill}</div>
        </div>
        <button type="button" className="xb" onClick={onClose} aria-label="Close">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M18 6 6 18M6 6l12 12" /></svg>
        </button>
      </header>

      <ol className="wfs">
        {flow.map((step, index) => {
          const cls = rejected ? (index === 0 ? 'done' : index === 1 ? 'rej' : '') : allDone || index < at ? 'done' : index === at ? 'cur' : '';
          return <li key={step} className={cls}><i>{cls === 'done' ? '✓' : cls === 'rej' ? '✕' : index + 1}</i>{step}</li>;
        })}
      </ol>

      <div className="tabs2 dtabs" role="tablist">
        <button type="button" role="tab" aria-selected={tab === 'd'} className={tab === 'd' ? 'on' : ''} onClick={() => setTab('d')}>Details</button>
        <button type="button" role="tab" aria-selected={tab === 'f'} className={tab === 'f' ? 'on' : ''} onClick={() => setTab('f')}>Documents<b>{documents.length}</b></button>
        <button type="button" role="tab" aria-selected={tab === 'h'} className={tab === 'h' ? 'on' : ''} onClick={() => setTab('h')}>History</button>
        <button type="button" role="tab" aria-selected={tab === 'c'} className={tab === 'c' ? 'on' : ''} onClick={() => setTab('c')}>Comments<b>{comments.length}</b></button>
      </div>

      <div className="dbody">
        {tab === 'd' && (
          <section>
            <dl className="dlg">
              {details.map((row, index) => (
                <Row key={`${row.label}-${index}`} row={row} />
              ))}
            </dl>
          </section>
        )}

        {tab === 'f' && (
          <section>
            {documents.length === 0 && <p className="muted">No documents attached yet.</p>}
            <ul className="ls">
              {documents.map((doc, index) => (
                <li key={`${doc.name}-${index}`}>
                  <span className="li in">{/\.(jpe?g|png|gif|webp)$/i.test(doc.name) ? <ImageIcon size={17} /> : <FileText size={17} />}</span>
                  <div className="lt"><strong>{doc.name}</strong><small>{doc.meta || 'Attached'}</small></div>
                  {doc.data && (
                    <a className="btn btn-secondary btn-xs" href={doc.data} download={doc.name} aria-label={`Download ${doc.name}`}><Download size={15} /></a>
                  )}
                </li>
              ))}
            </ul>
            {onUpload && (
              <label className="drop">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 21V9M7 14l5-5 5 5M5 3h14" /></svg>
                <span>Drop files or <u>browse</u></span>
                <input type="file" hidden multiple onChange={event => { if (event.target.files?.length) void onUpload(event.target.files); event.target.value = ''; }} />
              </label>
            )}
          </section>
        )}

        {tab === 'h' && (
          <section>
            {history.length === 0 && <p className="muted">No history recorded yet.</p>}
            <ul className="hist">
              {history.map((entry, index) => (
                <li key={`${entry.title}-${index}`}><i /><div><b>{entry.title}</b><small>{entry.meta}</small></div></li>
              ))}
            </ul>
          </section>
        )}

        {tab === 'c' && (
          <section>
            {comments.length === 0 && <p className="muted">No comments yet.</p>}
            {comments.map(comment => (
              <div className="cm" key={comment.id}>
                <span className="avs">{comment.author.split(/\s+/).map(part => part[0]).slice(0, 2).join('').toUpperCase() || '—'}</span>
                <div><b>{comment.author}</b><small>{fmtDateTime(comment.createdAt)}</small><p>{comment.text}</p></div>
              </div>
            ))}
            {onComment && (
              <div className="cmi">
                <textarea rows={2} placeholder="Write a comment… use @ to mention" aria-label="Comment" value={draft} onChange={event => setDraft(event.target.value)} />
                <button
                  type="button"
                  className="btn btn-primary btn-xs"
                  disabled={posting || !draft.trim()}
                  onClick={async () => {
                    if (!draft.trim()) return;
                    setPosting(true);
                    try {
                      await onComment(draft.trim());
                      setDraft('');
                    } finally {
                      setPosting(false);
                    }
                  }}
                >Post</button>
              </div>
            )}
          </section>
        )}
      </div>

      {actions && <footer>{actions}</footer>}
    </AssetDrawer>
  );
}

function Row({ row }: { row: DetailRow }) {
  return (
    <>
      {row.section && <div className="sec">{row.section}</div>}
      <dt>{row.label}</dt>
      <dd>{row.value || '—'}</dd>
    </>
  );
}

/** Print a simple attachment list when the design offers a download. */
export function documentMeta(file: File): DocumentRow {
  const size = file.size > 1024 * 1024 ? `${(file.size / 1024 / 1024).toFixed(1)} MB` : `${Math.round(file.size / 1024)} KB`;
  return { name: file.name, meta: `${size} · ${new Date().toLocaleDateString('en-GB')}`, type: file.type };
}

export { escapeHtml };
