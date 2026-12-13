'use client';

import ProtoView from './ProtoView';
import { PROTO_DASHBOARDS, type ProtoModule } from './registry';

/**
 * Exact department dashboard: renders the signed-off prototype page
 * (design-mockups/prototype/<module>.html) inside a shadow root.
 * Read-only by design — the editable screens keep their functional views.
 */
export default function ProtoDashboard({ module }: { module: ProtoModule }) {
  const page = PROTO_DASHBOARDS[module];
  return <ProtoView css={page.css} html={page.html} label={page.label} />;
}
