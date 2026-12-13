/** Module ids the user hid from the sidebar (localStorage `erp_hidden_modules`). */
export function readHiddenModules(): string[] {
  try {
    const v = localStorage.getItem('erp_hidden_modules');
    return v ? (JSON.parse(v) as string[]) : [];
  } catch { return []; }
}
