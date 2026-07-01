import { NextRequest, NextResponse } from 'next/server';
import { getAll, createOrUpdate, deleteById } from '@/app/api/sync/store';

const ALLOWED_TABLES = [
  'employees', 'users', 'permits', 'assets', 'asset_requests', 'asset_inspections',
  'asset_history', 'inventory_transactions', 'finance_budgets', 'finance_activities',
  'lpos', 'purchase_requests', 'leave_requests', 'attendance', 'payroll',
  'performance_reviews', 'job_postings', 'candidates', 'strategy_goals',
  'strategy_initiatives', 'strategy_kpis', 'strategy_notifications', 'audit_logs',
  'projects', 'project_tasks', 'courses', 'tickets', 'integrations', 'campaigns',
  'social_posts', 'trails', 'admin_letters', 'admin_meetings', 'admin_documents',
  'admin_tasks', 'biz_processes', 'improvements', 'risks', 'innovations',
  'op_plans', 'attachments',
];

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const table = searchParams.get('table');
  if (!table || !ALLOWED_TABLES.includes(table)) {
    return NextResponse.json({ error: 'Invalid table' }, { status: 400 });
  }
  const data = await getAll(table);
  return NextResponse.json(data);
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { table, data } = body;
    if (!table || !ALLOWED_TABLES.includes(table) || !data) {
      return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
    }
    const result = await createOrUpdate(table, data);
    return NextResponse.json({ success: result });
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }
}

export async function DELETE(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const table = searchParams.get('table');
  const id = searchParams.get('id');
  if (!table || !ALLOWED_TABLES.includes(table) || !id) {
    return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
  }
  const result = await deleteById(table, id);
  return NextResponse.json({ success: result });
}
