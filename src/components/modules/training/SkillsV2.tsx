'use client';

import { useMemo } from 'react';
import PageV2 from '@/components/proto-v2/PageV2';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import type { FormField, PageConfig, Tone } from '@/components/proto-v2/types';
import { AUDIENCES, bestCert, costStage, covered, day, departmentCover, inRole, list, NAMED_GROUPS, num, OPEN_ENROLMENT, roleRows, seatsTaken, shiftDays, WHY, type Rec, type RoleRow } from '@/lib/training-rules';
import { downloadReportTable } from '@/lib/report-export';
import { ticks } from '../assets/parts';
import { percent, text } from '../marketing/useMarketing';
import { Bars, dayText, Facts, HeatView, money, Panel, plural, short, sum, type Saved } from '../projects/shared';
import DepartmentsView from './DepartmentsView';
import { HOME, useTraining } from './useTraining';

/* Training · Compliance & Skills (14-Training--compliance.html): what each role needs, who misses it, and the plan for next year. */

const TONE: Record<string, Tone> = { Covered: 'ok', Gap: 'at', 'Critical gap': 'cr' };

export default function SkillsV2() {
  const page = useTraining();
  const { data, today, year, save, courses, rules } = page;
  const rows = useMemo(() => roleRows(rules, data.staffList, data.groups, data, today), [rules, data, today]);

  const config = useMemo<PageConfig<RoleRow>>(() => {
    const plan = Number(year) + 1;
    const nameOf = (id: unknown) => text(page.course(id)?.name) || 'Removed course';
    const openFor = (personId: unknown, courseId: unknown) => data.enrollments.find(e => e.studentId === personId && e.courseId === courseId && OPEN_ENROLMENT.includes(text(e.status)));
    const share = (r: RoleRow) => r.people.length ? r.ready.length / r.people.length : 0;
    const needed = [...new Set(rules.map(rule => rule.courseId))];
    /** One line per missing person and course. */
    const gaps = (r: RoleRow) => r.gaps.flatMap(g => g.courseIds.map(courseId => ({ person: g.person, courseId, booked: openFor(g.person.id, courseId) })));
    const action = (r: RoleRow) => {
      const open = gaps(r);
      if (!r.people.length) return NAMED_GROUPS.includes(r.role) ? 'List who is in this group' : 'Nobody has this role now';
      if (!open.length) return '—';
      const booked = open.filter(g => g.booked);
      const seat = booked.find(g => text(g.booked?.batchName));
      if (booked.length === open.length) return seat ? `Booked: ${text(seat.booked?.batchName)}` : 'All on the waiting list';
      return `${open.length - booked.length} to book${booked.length ? `, ${booked.length} booked` : ''}`;
    };
    /** What the centre needs next year: today's gaps and every certificate that ends before the year is over, with the cost per seat the course had so far. */
    const needs = data.courses.filter(c => c.status !== 'Archived').map(c => {
      const people = new Set<string>();
      rows.forEach(r => gaps(r).filter(g => g.courseId === c.id).forEach(g => people.add(text(g.person.id))));
      data.staffList.forEach(p => { const cert = bestCert(data.certificates, p.id, c.id); if (cert && day(cert.expiryDate) && day(cert.expiryDate) <= `${plan}-12-31` && day(cert.expiryDate) >= shiftDays(today, -365)) people.add(text(p.id)); });
      const costs = data.costs.filter(x => x.courseId === c.id && ['Approved', 'Paid'].includes(costStage(x)));
      const seats = sum([...new Set(costs.length ? data.sessions.filter(s => s.courseId === c.id && s.status !== 'Cancelled') : [])], s => seatsTaken(data.enrollments, s.id));
      const each = seats ? sum(costs, x => num(x.paidAmount) || num(x.amount)) / seats : 0;
      return { c, n: people.size, cost: Math.round(each * people.size) };
    }).filter(item => item.n).sort((a, b) => b.n - a.n);
    const planCost = sum(needs, item => item.cost);
    const asked = data.enrollments.filter(e => e.why === WHY.self && day(e.enrollDate).startsWith(year)).length;
    const cellOf = (person: Rec, courseId: string) => {
      const own = rules.filter(rule => rule.courseId === courseId && inRole(person, rule.role, data.groups));
      if (!own.length) return bestCert(data.certificates, person.id, courseId) ? 'Extra' : '';
      return own.every(rule => covered(rule, person.id, data, today)) ? 'Yes' : openFor(person.id, courseId) ? 'Booked' : 'Missing';
    };
    const CELL: Record<string, Tone> = { Yes: 'ok', Extra: 'in', Booked: 'at', Missing: 'cr' };
    const peopleIn = (from: RoleRow[]) => data.staffList.filter(p => from.some(r => r.people.some(x => x.id === p.id)));
    const file = async (title: string, headers: string[], table: (string | number)[][], empty: string): Promise<Saved> => {
      if (!table.length) return { error: empty };
      try { await downloadReportTable({ title, subtitle: `Training · ${dayText(today)}`, orientation: 'landscape', headers, rows: table }, 'xlsx', 'Training'); return { message: `${title} downloaded` }; } catch { return { error: 'The file could not be created. Please try again.' }; }
    };
    const roles = [...new Set([...AUDIENCES.slice(1), ...data.staffList.map(p => text(p.role)).filter(Boolean).sort()])];
    const ruleFields: FormField[] = [{ name: 'course', label: 'Required course', kind: 'select', options: page.published.map(c => courses.label(c.id)), required: true }, { name: 'beforeShift', label: 'Needed before first shift', kind: 'select', options: ['No', 'Yes'], required: true }, { name: 'renewMonths', label: 'Renew every (months)', kind: 'number' }];
    const own = (r: RoleRow) => r.rules.filter(rule => rule.own);
    const base = page.extras();
    const asRec = (r: RoleRow) => ({ id: r.id });
    return {
      title: 'Compliance & Skills', purpose: 'Training · which skills each role needs, who is missing them, and the training plan that closes the gap', crumb: 'Compliance & Skills', home: HOME, icon: 'shield', titleFirst: true, onRefresh: page.reload,
      idOf: r => r.id, detailRef: r => plural(r.people.length, 'person').replace('persons', 'people'), detailTitle: r => r.role, statusOf: r => r.status, statusTone: TONE, dateOf: () => undefined, searchText: r => `${r.role} ${r.rules.map(rule => nameOf(rule.courseId)).join(' ')}`,
      listTitle: 'Roles', emptyText: 'No role rule yet. Start with Add role rule.',
      columns: [
        { key: 'role', label: 'Role' }, { key: 'required', label: 'Required', value: r => r.rules.map(rule => nameOf(rule.courseId)).join(', '), clamp: true }, { key: 'people', label: 'Staff in role', kind: 'num', value: r => String(r.people.length) },
        { key: 'covered', label: 'Covered', kind: 'progress', value: r => String(Math.round(share(r) * 100)) }, { key: 'gaps', label: 'Gaps', kind: 'num', value: r => String(r.gaps.length) }, { key: 'next', label: 'Next action', value: action }, { key: 'status', label: 'Status', kind: 'status' },
      ],
      kpis: () => {
        const checks = rows.flatMap(r => r.rules.map(rule => ({ n: r.people.length, ok: r.people.filter(p => covered(rule, p.id, data, today)).length })));
        const [all, done] = [sum(checks, c => c.n), sum(checks, c => c.ok)];
        const missing = new Map<string, boolean>();
        rows.forEach(r => gaps(r).forEach(g => missing.set(text(g.person.id), (missing.get(text(g.person.id)) ?? true) && !!g.booked)));
        const critical = rows.filter(r => r.status === 'Critical gap');
        const fresh = data.staffList.filter(p => day(p.joinDate) > shiftDays(today, -30) && day(p.joinDate) <= today);
        const inducted = fresh.filter(p => data.enrollments.some(e => e.studentId === p.id && !['Cancelled', 'Rejected'].includes(text(e.status)))).length;
        const full = rows.filter(r => r.people.length && r.status === 'Covered').length;
        return [
          { label: 'Mandatory done', value: percent(done, all), note: rules.length ? 'Target 100%' : 'No role rule yet', tone: !all ? 'nu' : done === all ? 'ok' : done / all >= 0.9 ? 'at' : 'cr', icon: 'check' },
          { label: 'Roles fully covered', value: rows.length ? `${full} of ${rows.length}` : '—', note: rows.length ? 'Every required certificate' : 'Add the first rule', tone: !rows.length ? 'nu' : full === rows.length ? 'ok' : 'at', icon: 'shield', tab: 'Covered' },
          { label: 'People with a gap', value: String(missing.size), note: missing.size ? `${[...missing.values()].filter(Boolean).length} already booked` : 'Nobody', tone: missing.size ? 'at' : 'ok', icon: 'users', tab: 'Gap' },
          { label: 'Critical gaps', value: String(sum(critical, r => r.gaps.filter(g => g.critical).length)), note: critical.length ? critical.map(r => r.role).slice(0, 2).join(', ') : 'Nobody is at risk', tone: critical.length ? 'cr' : 'ok', icon: 'alert', tab: 'Critical gap' },
          { label: 'New joiners · 30 days', value: String(fresh.length), note: fresh.length ? `${inducted} on a course` : 'Nobody joined', tone: !fresh.length ? 'nu' : inducted === fresh.length ? 'ok' : 'at', icon: 'user' },
          { label: `Plan ${plan}`, value: planCost ? short(planCost) : needs.length ? plural(sum(needs, n => n.n), 'seat') : '—', note: planCost ? 'From the gaps' : needs.length ? 'No cost recorded yet' : 'Nothing needed', tone: needs.length ? 'in' : 'nu', icon: 'coins' },
        ];
      },
      tabs: ['Covered', 'Gap', 'Critical gap'].map(label => ({ label, match: (r: RoleRow) => r.status === label })),
      filters: [{ key: 'dept', label: 'Department', value: r => [...new Set(r.people.map(p => text(p.dept)).filter(Boolean))] }],
      panels: () => <>
        <Panel title="Covered by role" sub="People with every required certificate" icon="shield" empty={!rows.length && 'No role rule yet. Add what each role needs.'}><Bars items={[...rows].sort((a, b) => share(b) - share(a)).slice(0, 8).map(r => ({ key: r.id, label: `${r.role} · ${r.ready.length} / ${r.people.length}`, share: share(r), text: percent(r.ready.length, r.people.length), tone: TONE[r.status] }))} /></Panel>
        <Panel title={`Training needs ${plan}`} sub="Built from the gaps, expiries and requests" icon="target" empty={!needs.length && !asked && 'No gap, no expiry and no request yet.'}><Facts items={[...needs.slice(0, 6).map(({ c, n, cost }): [string, string] => [text(c.name), `${plural(n, 'person').replace('persons', 'people')} · ${cost ? money(cost) : 'no cost recorded'}`]), ...(asked ? [['Asked by staff', plural(asked, 'request')] as [string, string]] : [])]} /></Panel>
      </>,
      views: [{ label: 'Matrix', render: from => needed.length ? <HeatView columns={needed.map(nameOf)} rows={peopleIn(from).map(p => ({ id: text(p.id), label: text(p.name), cells: needed.map(courseId => { const word = cellOf(p, courseId); return { text: word || '—', tone: CELL[word] || '', title: `${text(p.name)} · ${nameOf(courseId)}: ${word || 'not needed'}` }; }) }))} /> : <div className="empty"><b>No role rule yet</b><p>Start with Add role rule.</p></div> }, {
        label: 'Departments', always: true, render: () => <DepartmentsView cover={departmentCover(rules, data.staffList, data.groups, data, today)} safety={data.safety}
          book={gap => save('enrolments', { action: 'nominate', studentId: gap.empId, courseId: gap.courseId, reason: `Safety work without a certificate: ${gap.duty}, ${gap.work} on ${dayText(gap.date)}` })} />,
      }],
      extraButtons: [
        { label: 'Skills matrix', icon: 'grid', run: () => file('Skills matrix', ['Employee', 'Department', 'Role', ...needed.map(nameOf)], needed.length ? data.staffList.map(p => [text(p.name), text(p.dept), text(p.role), ...needed.map(id => cellOf(p, id) || '—')]) : [], 'Add a role rule first: the matrix shows who has what each role needs.') },
        { label: `Training needs ${plan}`, icon: 'target', run: () => file(`Training needs ${plan}`, ['Course', 'People', 'Estimated cost AED', 'Basis'], needs.map(({ c, n, cost }) => [text(c.name), n, cost, cost ? 'Cost per seat so far' : 'No cost recorded']), 'Nothing is needed next year yet.') },
      ],
      createLabel: 'Add role rule', onCreate: () => undefined,
      form: { title: 'Add role rule', submit: 'Save rule', sections: [{ legend: 'Rule', fields: [{ name: 'role', label: 'Role', kind: 'select', options: roles, required: true }, ...ruleFields] }], hint: v => <p className="fnote">{v.role ? `${data.staffList.filter(p => inRole(p, v.role, data.groups)).length} people have this role now. ` : ''}Everyone in the role who does not have the course is enrolled by itself when the rule is saved.</p>, onSubmit: v => save('rules', { ...v, action: 'save', courseId: courses.id(v.course) }) },
      actions: [
        { label: 'Book training', tone: 'primary', show: r => gaps(r).some(g => !g.booked), run: r => save('rules', { action: 'book', role: r.role }) },
        { label: 'Change rule', show: r => own(r).length > 0, ask: { title: 'Change rule', submit: 'Save', fields: r => [{ name: 'rule', label: 'Rule', kind: 'select', options: own(r).map(rule => nameOf(rule.courseId)), required: true }, { ...ruleFields[1], required: true }, ruleFields[2]], initial: r => { const one = own(r)[0]; return one ? { rule: nameOf(one.courseId), beforeShift: one.beforeShift ? 'Yes' : 'No', renewMonths: String(one.renewMonths || '') } : {} as Record<string, string>; } },
          run: (r, v = {}) => { const rule = own(r).find(item => nameOf(item.courseId) === v.rule); return save('rules', { action: 'save', id: rule?.id, role: r.role, courseId: rule?.courseId, beforeShift: v.beforeShift, renewMonths: v.renewMonths }); } },
        { label: 'Add a course to this role', ask: { title: 'Add a course to this role', submit: 'Save rule', fields: ruleFields }, run: (r, v = {}) => save('rules', { ...v, action: 'save', role: r.role, courseId: courses.id(v.course) }) },
        { label: 'Who is in this group', show: r => NAMED_GROUPS.includes(r.role), ask: { title: 'Who is in this group', submit: 'Save group', fields: [{ name: 'members', label: 'Employees', render: ticks(data.staffList.map(p => ({ key: text(p.id), label: `${text(p.name)} · ${text(p.dept)}` }))) }], initial: r => ({ members: list(data.groups[r.role]).length ? JSON.stringify(data.groups[r.role]) : '' }) }, run: (r, v = {}) => save('rules', { action: 'group', name: r.role, members: list(v.members) }) },
        { label: 'Remove rule', tone: 'danger', show: r => own(r).length > 0, ask: { title: 'Remove rule', submit: 'Remove', note: 'Certificates and enrolments stay. Nobody new is enrolled by this rule.', fields: r => [{ name: 'rule', label: 'Rule', kind: 'select', options: own(r).map(rule => nameOf(rule.courseId)), required: true }] }, run: (r, v = {}) => save('rules', { action: 'remove', id: own(r).find(item => nameOf(item.courseId) === v.rule)?.id }, 'Rule removed') },
      ],
      documents: r => base.documents(asRec(r)), history: r => r.rules.flatMap(rule => base.history({ id: rule.id })), comments: r => base.comments(asRec(r)), onComment: (r, words) => base.onComment(asRec(r), words), onAttach: (r, files) => base.onAttach(asRec(r), files),
      more: r => [
        ['Who is missing', gaps(r).map(g => `${text(g.person.name)} · ${nameOf(g.courseId)}${g.booked ? ` (${text(g.booked.status).toLowerCase()})` : page.missingFirst(g.courseId, g.person.id) ? ` (needs ${page.missingFirst(g.courseId, g.person.id)} first)` : ''}`).join(', ') || 'Nobody'],
        ...r.rules.map((rule): [string, string] => [nameOf(rule.courseId), [rule.beforeShift ? 'Needed before the first shift' : 'Needed', rule.renewMonths ? `renew every ${rule.renewMonths} months` : '', rule.own ? '' : 'set on the course itself'].filter(Boolean).join(' · ')]),
        ['People in this role', r.people.map(p => text(p.name)).join(', ') || 'Nobody yet'],
      ],
    };
  }, [page, rows, data, today, year, save, courses, rules]);

  return <ProtoV2 label="Compliance and skills"><PageV2 config={config} rows={rows} loading={page.loading} error={page.error || undefined} /></ProtoV2>;
}
