import {hasOrganizationAccess,inDepartment} from '@/lib/access-policy';
import { NextResponse, type NextRequest } from 'next/server';
import { authenticate, authenticateCsrf } from '@/lib/auth';

type Actor = { role?: string | null; dept?: string | null };
export const isFinanceStaff = (user: Actor) => hasOrganizationAccess(user) || inDepartment(user,'Finance','Accounting');
export const canReadFinance = (user: Actor) => isFinanceStaff(user);

export async function authenticateFinance(req: NextRequest, roles?: string[]) {
  const auth = await authenticate(req, roles);
  if (auth instanceof NextResponse) return auth;
  return canReadFinance(auth.user) ? auth : NextResponse.json({ error: 'Finance access is required.' }, { status: 403 });
}
export async function authenticateFinanceCsrf(req: NextRequest, roles?: string[]) {
  const auth = await authenticateCsrf(req, roles);
  if (auth instanceof NextResponse) return auth;
  return isFinanceStaff(auth.user) ? auth : NextResponse.json({ error: 'Only Finance staff or an administrator can change accounting records.' }, { status: 403 });
}
