/** Runs the reminder and escalation check every 30 minutes inside the ERP server. */
let started = false;
export function startApprovalReminders(intervalMs = 30 * 60 * 1000) {
  if (started) return;
  started = true;
  const tick = async () => {
    try {
      const { runSlaSweep } = await import('@/lib/approval-engine');
      const { collectWaitingItems } = await import('@/lib/approval-waiting');
      await runSlaSweep(await collectWaitingItems());
    } catch (err) {
      console.error('[approvals] reminder check failed:', err);
    }
  };
  setTimeout(tick, 60 * 1000);           // first pass a minute after start-up
  setInterval(tick, intervalMs).unref?.();
}
