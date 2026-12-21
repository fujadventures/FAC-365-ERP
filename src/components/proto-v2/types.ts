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
  /** With `ask`, the answers from the small form are passed as `values`. */
  run: (row: T, values?: Record<string, string>) => void;
  /** Ask for a few fields first (for example resolution notes or a rating). */
  ask?: { title: string; fields: FormField[]; submit: string; note?: string; initial?: (row: T) => Record<string, string> };
}

/** A filter chip above the table. Options default to the values found in the rows. */
export interface FilterDef<T> {
  key: string;
  label: string;
  value: (row: T) => string;
  options?: string[];
}

export interface BulkAction<T> {
  label: string;
  icon?: IconName;
  tone?: 'primary' | 'secondary' | 'danger';
  /** Rows this action may run on; the others are skipped. */
  applies?: (row: T) => boolean;
  run: (rows: T[]) => unknown;
}

export interface FormField {
  name: string;
  label: string;
  kind?: 'text' | 'number' | 'date' | 'textarea' | 'select' | 'money' | 'file';
  options?: string[];
  required?: boolean;
  wide?: boolean;
}

export interface FormSection {
  legend: string;
  fields: FormField[];
}

export interface PageConfig<T> {
  /** The first column is the title and the ref comes after it (IT pages): the title column gets the room. */
  titleFirst?: boolean;
  title: string;
  purpose: string;
  crumb: string;
  /** Department home in the breadcrumb. Defaults to Finance. */
  home?: { label: string; href: string };
  icon: IconName;
  columns: Column<T>[];
  kpis: (rows: T[]) => Kpi[];
  tabs?: Tab<T>[];
  chips?: string[];
  /** Prototype `rnote` line above the panels. */
  note?: ReactNode;
  /** Prototype `rgrid` panels (bars, lists). */
  panels?: (rows: T[]) => ReactNode;
  /** Status pill tones for the real status strings. */
  statusTone?: Record<string, Tone>;
  /** Approval stages shown in the drawer. */
  flow?: string[];
  /** The step of `flow` the record is at, when it differs from its status word (for example a project that is "On track" in "Execution"). */
  flowAt?: (row: T) => string;
  actions?: RowAction<T>[];
  history?: (row: T) => { title: string; meta: string }[];
  documents?: (row: T) => { name: string; meta: string; href?: string }[];
  form?: { title: string; sections: FormSection[]; submit: string; flowNote?: string; onSubmit: (values: Record<string, string>) => void; onDraft?: (values: Record<string, string>) => void;
    /** Live help under the fields, worked out from what has been typed (suggestions, computed values). */
    hint?: (values: Record<string, string>) => ReactNode };
  createLabel?: string;
  onCreate?: () => void;
  listTitle?: string;
  listSub?: string;
  emptyText?: string;
  idOf: (row: T) => string;
  /** Small line above the drawer heading. Defaults to `idOf`. Use it to show the ref, not the record id. */
  detailRef?: (row: T) => string;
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
  /** Date the reporting period filters on. Defaults to the first date column. */
  dateOf?: (row: T) => string | undefined;
  /** The page's own loader; Refresh runs it as well as the shared re-pull. */
  onRefresh?: () => unknown;
  /** Department name printed on Excel and PDF reports. Defaults to `home.label`. */
  reportSection?: string;
  /** Filter chips above the table (the first three show in the toolbar, all of them in the Filters panel). */
  filters?: FilterDef<T>[];
  /** Row Edit button. Omit to use `onEdit` for every row. */
  canEdit?: (row: T) => boolean;
  /** Deletes the record. The row disappears at once and the delete runs after the Undo window. */
  onDelete?: (row: T) => unknown;
  /** true: may delete. A string: the delete button is shown disabled with this reason. false: no delete button. */
  canDelete?: (row: T) => boolean | string;
  /** Row Download button. Defaults to a one-record PDF with the row's fields. */
  downloadRow?: (row: T) => unknown;
  /** Actions for the selected rows, shown in the bulk bar. */
  bulkActions?: BulkAction<T>[];
  /** Runs once when a record is opened in the drawer. */
  onOpen?: (row: T) => void;
  /** Extra key/value pairs in the drawer, under the columns. */
  more?: (row: T) => [string, string][];
  /**
   * The design's view switch in the list card (`.seg2`: Table, Board, Calendar …).
   * A view without `render` is the table. Other views get the rows after tabs,
   * filters and search, and `open` opens a record in the drawer.
   */
  views?: { label: string; render?: (rows: T[], open: (row: T) => void) => ReactNode }[];
  /** Tab and view chosen when the page opens (for example from `?tab=Mine`). */
  initialTab?: string;
  initialView?: string;
  /** Extra sections in the drawer's Details tab, under "More details" (checklists, scores). */
  drawerExtra?: (row: T) => ReactNode;
}
