import type { ReactNode } from 'react';
import type { IconName } from './icons';

/** Prototype pill tones: ok green, at amber, in blue, cr red, nu neutral. */
export type Tone = 'ok' | 'at' | 'in' | 'cr' | 'nu';

/** Cell kinds match the prototype's column specs (build.py `col_parts`). */
export type ColumnKind = 'text' | 'money' | 'date' | 'person' | 'status' | 'num' | 'ref' | 'progress';

export interface Column<T> {
  key: string;
  label: string;
  kind?: ColumnKind;
  /** Text for one row. Falls back to `row[key]`. */
  value?: (row: T) => string;
  /** Status pill tone. Falls back to `statusTone[row.status]`. */
  tone?: (row: T) => Tone;
  /** Hide the column and its amount (used when the user may not see money). */
  hidden?: boolean;
}

export interface Kpi {
  label: string;
  value: string;
  note: string;
  tone?: Tone;
  icon?: IconName;
  /** Tab this tile opens when clicked. */
  tab?: string;
}

export interface Tab<T> {
  label: string;
  match?: (row: T) => boolean;
}

export interface RowAction<T> {
  label: string;
  tone?: 'primary' | 'secondary' | 'danger';
  show?: (row: T) => boolean;
  /**
   * Fields the person fills before the action runs (a reason, a file, a
   * payment reference). With fields the button opens a small dialog in the
   * design's form style; without them it runs at once.
   */
  fields?: FormField[] | ((row: T) => FormField[]);
  /** Dialog heading and button; default to the action label. */
  title?: string;
  submit?: string;
  /** One line under the dialog heading. */
  intro?: string;
  /** Leave the drawer open after the action (e.g. a download). */
  keepOpen?: boolean;
  /**
   * Runs the action. A returned string is shown as the confirmation; a thrown
   * error is shown instead, and the dialog stays open.
   */
  run: (row: T, values: Record<string, string>) => void | string | Promise<void | string>;
}

export interface FormField {
  name: string;
  label: string;
  kind?: 'text' | 'number' | 'date' | 'textarea' | 'select' | 'money' | 'file' | 'lines' | 'custom';
  options?: string[];
  /** kind 'custom': draws the input. The value is a string (JSON for structured data). */
  render?: (value: string | undefined, set: (value: string) => void, id: string) => ReactNode;
  required?: boolean;
  wide?: boolean;
  /** Starting value (an edit form, a default date). */
  value?: string;
  /** Short help under the field. */
  hint?: string;
  /** File fields: how many files at most. */
  maxFiles?: number;
}

export interface FormSection {
  legend: string;
  fields: FormField[];
}

/** A toolbar button that opens a small form not tied to one record (a new customer, a receipt). */
export interface ToolAction {
  label: string;
  icon?: IconName;
  title?: string;
  intro?: string;
  submit?: string;
  show?: boolean;
  fields: FormField[] | (() => FormField[]);
  /** A returned string is the confirmation; a thrown error stays in the dialog. */
  run: (values: Record<string, string>) => void | string | Promise<void | string>;
}

export interface ChipFilter<T> { label: string; of: (row: T) => string }

export interface PageConfig<T> {
  title: string;
  purpose: string;
  crumb: string;
  /** Department home in the breadcrumb. Defaults to Finance. */
  home?: { label: string; href: string };
  icon: IconName;
  columns: Column<T>[];
  kpis: (rows: T[]) => Kpi[];
  tabs?: Tab<T>[];
  /**
   * Filter chips in the list toolbar. A plain label filters by the column with
   * that label; `of` gives the value to filter by when no column fits.
   * A chip that matches no column and has no `of` is not shown.
   */
  chips?: (string | ChipFilter<T>)[];
  /** The record's date (YYYY-MM-DD…). When set, the header's period and year pickers filter the list. */
  dateOf?: (row: T) => string | undefined;
  /** Reloads the records; the header's Refresh button calls it. Without it the button is not shown. */
  onRefresh?: () => void | Promise<void>;
  /** Which records the "All" tab shows. Defaults to every record. */
  allMatch?: (row: T) => boolean;
  /** Tab and search text the page opens with (for links from other pages). */
  start?: { tab?: string; query?: string };
  /** Toolbar buttons that open a small form without a record. */
  toolActions?: ToolAction[];
  /** Prototype `rnote` line above the panels. */
  note?: ReactNode;
  /** Prototype `rgrid` panels (bars, lists). */
  panels?: (rows: T[]) => ReactNode;
  /** Status pill tones for the real status strings. */
  statusTone?: Record<string, Tone>;
  /** Approval stages shown in the drawer. */
  flow?: string[];
  /** Per-row stages, for pages that list more than one kind of record. Overrides `flow`. */
  flowFor?: (row: T) => string[] | undefined;
  actions?: RowAction<T>[];
  history?: (row: T) => { title: string; meta: string }[];
  documents?: (row: T) => { name: string; meta: string; href?: string; onOpen?: () => void }[];
  form?: {
    title: string;
    sections: FormSection[];
    submit: string;
    flowNote?: string;
    /** Show "Save as draft"; it calls onSubmit with `draft: true`. */
    allowDraft?: boolean;
    /** `row` is set when the form was opened to edit a record. A thrown error is shown in the form. */
    /** May return a promise: the form stays open, and a rejection shows its message in the form. */
    onSubmit: (values: Record<string, string>, ctx: { row?: T; draft: boolean }) => void | string | Promise<void | string>;
  };
  /** Drawer button that reopens the form filled with a record's values. */
  editForm?: { label?: string; show: (row: T) => boolean; values: (row: T) => Record<string, string> };
  /** Notes at the top of the drawer's Details tab (a return reason, a warning). */
  rowNotes?: (row: T) => { text: ReactNode; tone?: Tone }[];
  createLabel?: string;
  onCreate?: () => void;
  listTitle?: string;
  listSub?: string;
  emptyText?: string;
  idOf: (row: T) => string;
  /** The reference shown to people (drawer and dialog headings). Defaults to idOf. */
  refOf?: (row: T) => string;
  /** Drawer heading. Defaults to the second column, then the first. */
  detailTitle?: (row: T) => string;
  /** Text used by the search box. */
  searchText?: (row: T) => string;
  statusOf: (row: T) => string;
  /**
   * Label shown for the record on screen, when the design names its stages
   * differently from the stored status. The record keeps `statusOf`; the pill
   * and the stage strip show this. Omit it when the design uses the same names.
   */
  stageOf?: (row: T) => string;
  /** Several `rnote` lines (the design can show more than one). Shown after `note`. */
  notes?: { text: ReactNode; tone?: Tone }[];
  /** Extra toolbar buttons from the design, before the main button. A button with `disabledReason` is shown disabled with that reason as its tooltip. A button with `preset` opens the new-record form with those values filled in. */
  extraButtons?: { label: string; icon?: IconName; run?: (ctx: { query: string; tab: string }) => void; disabledReason?: string; preset?: Record<string, string> }[];
  /** Drawer Comments tab. */
  comments?: (row: T) => { who: string; when: string; text: string }[];
  onComment?: (row: T, text: string) => void;
  /** Drawer "Edit" button (left side of the drawer footer, as in the design). */
  onEdit?: (row: T) => void;
  /** Extra key/value pairs in the drawer, under the columns. */
  more?: (row: T) => [string, string][];
}
