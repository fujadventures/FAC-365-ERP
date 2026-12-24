'use client';
import type { ReactNode } from 'react';
import { DEPT_TO_MODULE } from '@/data/constants';
import {
  Home, Building2, LayoutGrid, Wallet, Users, Package, Landmark, Target, Megaphone, CalendarDays,
  Monitor, MapPin, Compass, GraduationCap, FolderKanban, BadgeCheck, type LucideIcon,
} from 'lucide-react';

export interface DepartmentDoor {
  id: string;
  label: string;
  icon: string;
}

interface Props {
  departments: DepartmentDoor[];
  selected: string;
  /** Organisation access (admin, or Manager in Management): show every department. */
  org: boolean;
  /** "Admin" or "Manager", shown beside the grid heading. */
  tag: string;
  /** The user's department name, used when no department module matches it. */
  ownDept: string;
  compact: boolean;
  onChoose: (id: string) => void;
  onHome: () => void;
}

const SHORT: Record<string, string> = {
  hr: 'HR', finance: 'Finance', assets: 'Assets', administration: 'Admin', strategy: 'Strategy',
  marketing: 'Marketing', events: 'Events', it: 'IT', destination: 'Destinations',
  exploration: 'Explore', training: 'Training', projects: 'Projects', services: 'Services',
};
const shortLabel = (d: DepartmentDoor) => SHORT[d.id] || d.label;

/* One recognisable icon per department, so the grid reads at a glance. */
export const DEPT_ICONS: Record<string, LucideIcon> = {
  finance: Wallet, hr: Users, assets: Package, administration: Landmark, strategy: Target,
  marketing: Megaphone, events: CalendarDays, it: Monitor, destination: MapPin, exploration: Compass,
  training: GraduationCap, projects: FolderKanban, services: BadgeCheck,
};

function DoorIcon({ door }: { door: DepartmentDoor }) {
  const Icon = DEPT_ICONS[door.id];
  if (Icon) return <span className="sand-door-icon" aria-hidden="true"><Icon size={18} /></span>;
  return door.icon
    ? <span className="sand-door-icon" aria-hidden="true" dangerouslySetInnerHTML={{ __html: door.icon }} />
    : <span className="sand-door-icon" aria-hidden="true"><Building2 size={18} /></span>;
}

/** The department area. It is always the "Department rail" navigation, so the
    same buttons exist in every mode: a grid for organisation users, a single
    "Your department" card for everyone else, and icons when collapsed. */
export function DepartmentArea({ departments, selected, org, tag, ownDept, compact, onChoose, onHome }: Props) {
  const homeButton = (cls: string, withText: boolean) => (
    <button type="button" className={cls + (selected === 'home' ? ' active' : '')} aria-label="Home workspace" title="Home" onClick={onHome}>
      <span className="sand-door-icon" aria-hidden="true"><Home size={18} /></span>
      {withText && <span>Home</span>}
    </button>
  );

  if (compact) {
    return (
      <div className="department-rail sand-rail-doors" role="navigation" aria-label="Department rail">
        {homeButton('rail-destination', false)}
        {departments.map(d => (
          <button key={d.id} type="button" className={'rail-destination' + (selected === d.id ? ' active' : '')}
            aria-label={d.label + ' workspace'} title={d.label} onClick={() => onChoose(d.id)}>
            <DoorIcon door={d} />
          </button>
        ))}
      </div>
    );
  }

  // Somebody covering for the organization manager opens every department too; named buttons only fit a few.
  if (org || departments.length > 4) return <OrgGrid departments={departments} selected={selected} tag={tag} onChoose={onChoose} homeButton={homeButton} />;

  const own = departments.find(d => d.id === DEPT_TO_MODULE[ownDept]) || departments[0];
  return (
    <div className="department-rail sand-depts" role="navigation" aria-label="Department rail">
      <button type="button" className={'sand-own-dept' + (own && selected === own.id ? ' active' : '')}
        aria-label={(own?.label || ownDept || 'My') + ' workspace'} title={own?.label || ownDept}
        onClick={() => (own ? onChoose(own.id) : onHome())}>
        {own ? <DoorIcon door={own} /> : <span className="sand-door-icon" aria-hidden="true"><Building2 size={18} /></span>}
        <span className="sand-own-text"><small>Your department</small><strong>{own?.label || ownDept}</strong></span>
      </button>
      {departments.filter(d => d !== own).map(d => (
        <button key={d.id} type="button" className={'sand-own-extra' + (selected === d.id ? ' active' : '')}
          aria-label={d.label + ' workspace'} title={d.label} onClick={() => onChoose(d.id)}>
          <DoorIcon door={d} /><span>{d.label}</span>
        </button>
      ))}
      {homeButton('sand-own-home', true)}
    </div>
  );
}

/** Organisation users get every department. The grid never folds: it stays
    open on Home and inside a department, with the current one highlighted,
    so any department is one click away. */
function OrgGrid({ departments, selected, tag, onChoose, homeButton }: {
  departments: DepartmentDoor[];
  selected: string;
  tag: string;
  onChoose: (id: string) => void;
  homeButton: (cls: string, withText: boolean) => ReactNode;
}) {
  return (
    <div className="department-rail sand-depts" role="navigation" aria-label="Department rail">
      <div className="sand-depts-toggle open sand-depts-head">
        <LayoutGrid size={16} aria-hidden="true" />
        <span className="sand-depts-title">All departments</span>
        <span className="sand-tag">{tag}</span>
      </div>
      <div className="sand-dept-grid" id="sand-dept-grid">
        {homeButton('sand-dept-tile', true)}
        {departments.map(d => (
          <button key={d.id} type="button" className={'sand-dept-tile' + (selected === d.id ? ' active' : '')}
            aria-label={d.label + ' workspace'} aria-current={selected === d.id ? 'page' : undefined} title={d.label} onClick={() => onChoose(d.id)}>
            <DoorIcon door={d} />
            <span>{shortLabel(d)}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
