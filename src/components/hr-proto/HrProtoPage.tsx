'use client';

import ProtoView from '@/components/proto/ProtoView';
import { baseCss } from './generated/base-css';
import { html as leaveHtml, pageCss as leaveCss } from './generated/leave';

/*
 * Renders the approved HR prototype page's actual HTML + CSS inside a shadow
 * root, so the ERP shows the exact design (no reimplementation drift).
 * The app still owns the sidebar and top bar.
 */
const PAGES = {
  leave: { html: leaveHtml, css: baseCss + '\n' + leaveCss, label: 'Leave management' },
} as const;

export default function HrProtoPage({ page }: { page: keyof typeof PAGES }) {
  const p = PAGES[page];
  return <ProtoView css={p.css} html={p.html} label={p.label} />;
}
