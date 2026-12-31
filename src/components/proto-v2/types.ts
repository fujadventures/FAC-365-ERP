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
  /** Keep long names to two lines in the table; the full text shows on hover and in the drawer. */
  clamp?: boolean;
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
  /** Draws the tab itself, in place of the list and its toolbar. */
  render?: (open: (row: T) => void) => ReactNode;
}

/**
 * What a save may report back. With `error` the form or question window stays
 * open and shows it, so nothing typed is lost; `message` is shown as the toast.
 */
export interface SaveResult { error?: string; message?: string }

export interface RowAction<T> {
  label: string;
  tone?: 'primary' | 'secondary' | 'danger';
  show?: (row: T) => boolean;
  /** With `ask`, the answers from the small form are passed as `values`. */
  run: (row: T, values?: Record<string, string>) => unknown;
  /** Ask for a few fields first (for example resolution notes or a rating). */
  ask?: { title: string; fields: FormField[] | ((row: T) => FormField[]); submit: string; note?: string; initial?: (row: T) => Record<string, string>;
    /** Other answers to fill in when a list is chosen (for example a saved reply). */
    onValue?: (name: string, values: Record<string, string>) => Record<string, string> };
}

/** A filter chip above the table. Options default to the values found in the rows. */
export interface FilterDef<T> {
  key: string;
  label: string;
  /** One word, or several when a row belongs to more than one choice. */
  value: (row: T) => string | string[];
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
  /** Options that depend on what is already chosen (for example the tasks of the chosen project). */
  optionsOf?: (values: Record<string, string>) => string[];
  required?: boolean;
  wide?: boolean;
  /** A select where several options may be chosen; the value is "a, b". */
  multiple?: boolean;
  /** A file field that also takes MP4 clips. */
  video?: boolean;
  /** A file field that also takes GPX tracks, or takes nothing else. */
  gpx?: boolean | 'only';
  /** A file field that also takes a saved email (.eml, .msg). */
  mail?: boolean;
  /** The largest file a file field takes, in MB. Without it: 10. */
  maxMb?: number;
  /** Draws the field itself (a record picker, a signature, a checklist). It still reads and writes one text value, under the usual label. */
  /** With `render`: drawn as it is, without a label, for a box that is not always there. It brings its own `ff` box. */
  bare?: boolean;
  render?: (field: { id: string; value: string; onChange: (value: string) => void; values: Record<string, string> }) => ReactNode;
}

export interface FormSection {
  legend: string;
  fields: FormField[];
}

/** What a form that draws its own window works with. */
export interface FormKit {
  values: Record<string, string>;
  fill: (patch: Record<string, string>) => void;
  /** Fields that were empty when the person pressed the submit button. */
  errors: Record<string, boolean>;
  saving: boolean;
  /** Why it was not saved. */
  error: string;
  editing: boolean;
  title: string;
  submit: string;
  close: () => void;
  draft?: () => void;
  say: (words: string) => void;
}

/** A form window: the page's own new-record form, or one opened by an extra button. */
export interface PageForm {
  title: string;
  sections: FormSection[];
  submit: string;
  flowNote?: string;
  onSubmit: (values: Record<string, string>) => unknown;
  onDraft?: (values: Record<string, string>) => unknown;
  /** Live help under the fields, worked out from what has been typed (suggestions, computed values). */
  hint?: (values: Record<string, string>) => ReactNode;
  /** Other fields to fill in when one changes (for example from a chosen template). */
  onValue?: (name: string, values: Record<string, string>) => Record<string, string>;
  /** Draws everything inside the window (a wide form with a side column). `sections` still says which fields are required. */
  render?: (kit: FormKit) => ReactNode;
  /** With `render`: more fields that are still empty, worked out from the values. */
  missing?: (values: Record<string, string>) => string[];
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
  flow?: string[] | ((row: T) => string[]);
  actions?: RowAction<T>[];
  history?: (row: T) => { title: string; meta: string }[];
  documents?: (row: T) => { name: string; meta: string; href?: string }[];
  form?: PageForm;
  createLabel?: string;
  onCreate?: () => void;
  /** Values the create form opens with. */
  createPreset?: Record<string, string>;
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
  /** Extra toolbar buttons from the design, before the main button. A button with `disabledReason` is shown disabled with that reason as its tooltip. A button with `preset` opens the new-record form with those values filled in; one with `form` opens that form instead; one with `view` shows the list that way, one with `tab` opens that tab. */
  extraButtons?: { label: string; icon?: IconName; run?: (ctx: { query: string; tab: string }) => unknown; disabledReason?: string; preset?: Record<string, string>; form?: PageForm; view?: string; tab?: string }[];
  /** Drawer Comments tab. */
  comments?: (row: T) => { who: string; when: string; text: string }[];
  onComment?: (row: T, text: string) => void;
  /** Files dropped in the drawer's Documents tab, as JSON [{ name, size, data }]. */
  onAttach?: (row: T, files: string) => unknown;
  /** Edits the record in the page's own form window, filled in with `values(row)`. Replaces `onEdit`. */
  edit?: { title: string; submit: string; sections?: FormSection[]; values: (row: T) => Record<string, string>; onSave: (row: T, values: Record<string, string>) => unknown };
  /** Other ways to show the filtered rows (the design's Table / Cards / Board switch). */
  views?: { label: string; /** Drawn without rows too, when it shows more than the list. */ always?: boolean; render: (rows: T[], open: (row: T) => void) => ReactNode }[];
  /** The view shown first. Defaults to the table. */
  firstView?: string;
  /** Order of the view switch, "Table" included, when the design's differs from Table first. */
  viewOrder?: string[];
  /** The design shows no All tab on this page (Approvals). */
  noAllTab?: boolean;
  /** The drawer's Documents tab also takes MP4 clips. */
  attachVideo?: boolean;
  /** The drawer's Documents tab also takes GPX tracks. */
  attachGpx?: boolean;
  /** The tab shown first. Defaults to All. */
  firstTab?: string;
  /** Panels in one row. Defaults to 2. */
  panelColumns?: number;
  /** Stage lit in the drawer's stage strip, when it is not the status itself. */
  flowStage?: (row: T) => string;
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
  /** What a link asked for: open this record, or the new-record form (or the form of the extra button named here) with these values. Runs once for each `key`. `tab` opens that tab of the list. */
  start?: { key: string; id?: string; tab?: string; form?: Record<string, string>; button?: string; done?: () => void };
  /** Runs once when a record is opened in the drawer. */
  onOpen?: (row: T) => void;
  /** A box at the top of the drawer's Details, above the summary. */
  detailTop?: (row: T) => ReactNode;
  /** Columns hidden until the person ticks them under Customise (a long report keeps its first columns in view). */
  hiddenColumns?: string[];
  /** Extra key/value pairs in the drawer, under the columns. */
  more?: (row: T) => [string, string][];
}
