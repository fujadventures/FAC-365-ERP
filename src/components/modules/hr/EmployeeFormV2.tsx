'use client';

import { useEffect, useState } from 'react';
import Icon from '@/components/proto-v2/icons';
import { DEPARTMENTS as STATIC_DEPARTMENTS } from '@/data/hr';
import { useAdminDeptNames } from '@/hooks/useAdminDepts';
import { apiJson } from '@/lib/api-client';
import { CONTRACTS, GENDERS, MARITAL, PRIVATE_FIELDS, REGISTER_FIELDS, RELATIONS, STATUSES, text, VISAS, WORK_FIELDS, type Rec } from '@/lib/hr-profile-rules';
import type { Employee } from '@/types';
import { post } from '../projects/shared';

/*
 * The one form that adds and changes an employee. It saves through
 * /api/hr/employee-profile, which keeps the private fields out of the shared
 * employee register.
 */

type Option = [value: string, label: string];
interface Field { name: string; label: string; type?: 'date' | 'number' | 'email' | 'tel' | 'textarea'; options?: Option[]; list?: string[]; required?: boolean; wide?: boolean; hint?: string }
interface Lists { people: { id: string; name: string }[]; cards: { code: string; title: string; unit: string }[]; holders: string[] }

const same = (list: string[]): Option[] => list.map(item => [item, item]);
const NATIONALITIES = ['UAE', 'Bahrain', 'Bangladesh', 'Egypt', 'India', 'Iraq', 'Jordan', 'Kuwait', 'Lebanon', 'Morocco', 'Nepal', 'Oman', 'Pakistan', 'Palestine', 'Philippines', 'Qatar', 'Saudi Arabia', 'Sri Lanka', 'Sudan', 'Syria', 'Tunisia', 'United Kingdom', 'United States', 'Yemen'];

/** A photo is kept small (320 px) because every list that shows people loads it. */
export async function readPhoto(file: File): Promise<string> {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 10 * 1024 * 1024) throw new Error('Choose a JPG, PNG or WebP photo up to 10 MB.');
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode().catch(() => { throw new Error('This photo could not be read.'); });
    const side = Math.min(image.naturalWidth, image.naturalHeight);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 320;
    canvas.getContext('2d')?.drawImage(image, (image.naturalWidth - side) / 2, (image.naturalHeight - side) / 2, side, side, 0, 0, 320, 320);
    return canvas.toDataURL('image/jpeg', 0.86);
  } finally { URL.revokeObjectURL(url); }
}

export default function EmployeeFormV2({ employee, profile, onSaved, onClose }: { employee?: Rec; profile?: Rec; onSaved: (employee: Employee) => void; onClose: () => void }) {
  const departments = useAdminDeptNames(STATIC_DEPARTMENTS);
  const [lists, setLists] = useState<Lists>({ people: [], cards: [], holders: [] });
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(
    [...REGISTER_FIELDS, ...WORK_FIELDS, ...PRIVATE_FIELDS].map(key => [key, text(employee?.[key] ?? profile?.[key] ?? (key === 'status' ? 'Active' : ''))])));
  const [missing, setMissing] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    let live = true;
    apiJson<Lists>('/api/hr/employee-profile?lists=1').then(data => { if (live) setLists(data); })
      .catch(cause => { if (live) setError(cause instanceof Error ? cause.message : 'The lists could not be loaded.'); });
    return () => { live = false; };
  }, []);

  const set = (name: string, value: string) => { setDirty(true); setValues(now => ({ ...now, [name]: value })); };
  const close = () => { if (!dirty || window.confirm('Close without saving your changes?')) onClose(); };
  /** A value already on record stays selectable even when it is not on the list. */
  const keep = (options: Option[], name: string): Option[] => !values[name] || options.some(([value]) => value === values[name]) ? options : [[values[name], values[name]], ...options];

  const sections: { legend: string; note?: string; fields: Field[] }[] = [
    { legend: 'Work', fields: [
      { name: 'name', label: 'Full name', required: true }, { name: 'role', label: 'Job title', required: true },
      { name: 'dept', label: 'Department', options: same(departments), required: true }, { name: 'managerId', label: 'Reports to', options: lists.people.filter(person => person.id !== employee?.id).map(person => [person.id, person.name]) },
      { name: 'email', label: 'Work email', type: 'email', hint: 'Links the ERP login to this record' }, { name: 'phone', label: 'Work phone', type: 'tel' },
      { name: 'status', label: 'Status', options: same(STATUSES), required: true }, { name: 'workLocation', label: 'Work location' },
      { name: 'jobCode', label: 'Job card', options: lists.cards.map(card => [card.code, `${card.title} · ${card.code}`]), wide: true },
    ] },
    { legend: 'Contract', fields: [
      { name: 'join', label: 'Joining date', type: 'date' }, { name: 'probationEnd', label: 'Probation end', type: 'date' },
      { name: 'contractType', label: 'Contract type', options: same(CONTRACTS) }, { name: 'contractEnd', label: 'Contract end', type: 'date' },
      { name: 'grade', label: 'Grade' }, { name: 'schedule', label: 'Working hours' },
    ] },
    { legend: 'Personal · seen by HR and the employee', fields: [
      { name: 'nameAr', label: 'Name in Arabic', list: lists.holders, hint: 'The same spelling as the asset register links the assets this person holds' }, { name: 'birthDate', label: 'Date of birth', type: 'date' },
      { name: 'gender', label: 'Gender', options: same(GENDERS) }, { name: 'maritalStatus', label: 'Marital status', options: same(MARITAL) },
      { name: 'nationality', label: 'Nationality', options: same(NATIONALITIES) }, { name: 'dependants', label: 'Dependants', type: 'number' },
      { name: 'personalEmail', label: 'Personal email', type: 'email' }, { name: 'personalPhone', label: 'Personal phone', type: 'tel' },
      { name: 'address', label: 'Home address', type: 'textarea', wide: true },
    ] },
    { legend: 'Emergency contact', fields: [
      { name: 'emergencyName', label: 'Contact name' }, { name: 'emergencyRelation', label: 'Relation', options: same(RELATIONS) }, { name: 'emergencyPhone', label: 'Contact phone', type: 'tel' },
    ] },
    { legend: 'Papers and expiry dates', fields: [
      { name: 'visa', label: 'Residency', options: same(VISAS), wide: true },
      { name: 'emiratesId', label: 'Emirates ID number', hint: '15 digits, starts with 784' }, { name: 'emiratesIdExpiry', label: 'Emirates ID expiry', type: 'date' },
      { name: 'passportNo', label: 'Passport number' }, { name: 'passportExpiry', label: 'Passport expiry', type: 'date' },
      ...(values.visa === 'Citizen' ? [] : [
        { name: 'visaNo', label: 'Visa number' }, { name: 'visaExpiry', label: 'Visa expiry', type: 'date' as const },
        { name: 'labourCardNo', label: 'Labour card number' }, { name: 'labourCardExpiry', label: 'Labour card expiry', type: 'date' as const },
      ]),
      { name: 'insuranceNo', label: 'Health insurance number' }, { name: 'insuranceExpiry', label: 'Health insurance expiry', type: 'date' },
    ] },
    { legend: 'Skills', fields: [
      { name: 'education', label: 'Education', wide: true }, { name: 'skills', label: 'Skills', hint: 'Separate with commas' }, { name: 'languages', label: 'Languages', hint: 'Separate with commas' },
      { name: 'description', label: 'Remarks', type: 'textarea', wide: true },
    ] },
  ];

  async function submit() {
    if (busy) return;
    const empty = sections.flatMap(section => section.fields).filter(field => field.required && !values[field.name].trim()).map(field => field.name);
    setMissing(empty);
    if (empty.length) { setError('Fill in the marked fields.'); return; }
    setBusy(true); setError('');
    const part = (keys: readonly string[]) => Object.fromEntries(keys.map(key => [key, values[key]]));
    const result = await post('/api/hr/employee-profile', {
      action: 'save', id: employee?.id, employeeVersion: employee?._version, profileVersion: profile?.version, employee: part(REGISTER_FIELDS), profile: part([...WORK_FIELDS, ...PRIVATE_FIELDS]),
    });
    setBusy(false);
    if (result.error) setError(result.error); else onSaved(result.data?.employee as Employee);
  }

  const title = employee ? 'Edit profile' : 'Add employee';
  return (
    <div className="ov" onClick={e => { if (e.target === e.currentTarget) close(); }} onKeyDown={e => { if (e.key === 'Escape') close(); }}>
      <form className="mdl" role="dialog" aria-modal="true" aria-label={title} noValidate onSubmit={e => { e.preventDefault(); void submit(); }}>
        <header><h2>{employee ? `${title}: ${text(employee.name)}` : title}</h2><button type="button" className="xb" aria-label="Close" onClick={close}><Icon name="x" size={18} /></button></header>
        <div className="mb">
          {sections.map((section, at) => (
            <fieldset key={section.legend}><legend>{section.legend}</legend><div className="fg">
              {section.fields.map((field, i) => {
                const id = `ef-${field.name}`;
                const bad = missing.includes(field.name);
                const shared = { id, value: values[field.name], autoFocus: !at && !i, 'aria-invalid': bad || undefined, 'aria-describedby': field.hint ? `${id}-h` : undefined };
                return (
                  <div key={field.name} className={`ff${field.wide ? ' wide' : ''}${bad ? ' bad' : ''}`}>
                    <label htmlFor={id}>{field.label}{field.required ? <em aria-hidden="true">*</em> : null}</label>
                    {field.options ? (
                      <select {...shared} onChange={e => set(field.name, e.target.value)}><option value="">Select…</option>{keep(field.options, field.name).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
                    ) : field.type === 'textarea' ? <textarea {...shared} rows={2} onChange={e => set(field.name, e.target.value)} />
                      : <input {...shared} type={field.type ?? 'text'} min={field.type === 'number' ? 0 : undefined} dir={field.name === 'nameAr' ? 'auto' : undefined} list={field.list?.length ? `${id}-l` : undefined} onChange={e => set(field.name, e.target.value)} />}
                    {field.list?.length ? <datalist id={`${id}-l`}>{field.list.map(item => <option key={item} value={item} />)}</datalist> : null}
                    {field.hint ? <small id={`${id}-h`} style={{ color: 'var(--mute)', fontSize: 12 }}>{field.hint}</small> : null}
                    <small className="err" hidden={!bad}>This field is required</small>
                  </div>
                );
              })}
            </div></fieldset>
          ))}
          {error ? <p className="rnote cr" role="alert"><Icon name="alert" /><span>{error}</span></p> : null}
        </div>
        <footer>
          <button type="button" className="btn btn-secondary" onClick={close}>Cancel</button>
          <button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy}>{busy ? 'Saving…' : employee ? 'Save changes' : 'Add employee'}</button>
        </footer>
      </form>
    </div>
  );
}
