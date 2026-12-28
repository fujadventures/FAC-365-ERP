// Runs once when a new Next.js server instance starts.
// Starts the in-server BioCloud attendance auto-pull (Node runtime only —
// see node_modules/next/dist/docs/.../instrumentation.md: guard the
// node-only module behind NEXT_RUNTIME so the Edge build never imports it).
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  try {
    const { installProcessErrorLogging } = await import('@/lib/logger');
    installProcessErrorLogging();
  } catch (err) {
    console.error('[logger] failed to install process error logging:', err);
  }
  try {
    const { startBioCloudAutoSync } = await import('@/lib/biocloud-sync');
    startBioCloudAutoSync();
  } catch (err) {
    console.error('[biocloud] failed to start auto-sync:', err);
  }
  try {
    const { startApprovalReminders } = await import('@/lib/approval-scheduler');
    startApprovalReminders();
  } catch (err) {
    console.error('[approvals] failed to start the reminder job:', err);
  }
  try {
    const { startAssetJobs } = await import('@/lib/asset-jobs');
    startAssetJobs();
  } catch (err) {
    console.error('[assets] failed to start the daily checks:', err);
  }
  try {
    const { startTrainingJobs } = await import('@/lib/training-jobs');
    startTrainingJobs();
  } catch (err) {
    console.error('[training] failed to start the daily checks:', err);
  }
  try {
    const { startExplorationJobs } = await import('@/lib/exploration-jobs');
    startExplorationJobs();
  } catch (err) {
    console.error('[exploration] failed to start the field watch:', err);
  }
  try {
    const { startDestinationJobs } = await import('@/lib/destination-jobs');
    startDestinationJobs();
  } catch (err) {
    console.error('[destinations] failed to start the ranger watch:', err);
  }
  try {
    const { startHrJobs } = await import('@/lib/hr-jobs');
    startHrJobs();
  } catch (err) {
    console.error('[hr] failed to start the daily checks:', err);
  }
  try {
    const { startStrategyJobs } = await import('@/lib/strategy-jobs');
    startStrategyJobs();
  } catch (err) {
    console.error('[strategy] failed to start the daily run:', err);
  }
  try {
    const { startOrgJobs } = await import('@/lib/org-jobs');
    startOrgJobs();
  } catch (err) {
    console.error('[organization] failed to start the checks:', err);
  }
  try {
    const { startOfficeJobs } = await import('@/lib/office-jobs');
    startOfficeJobs();
  } catch (err) {
    console.error('[administration] failed to start the daily reminders:', err);
  }
  try {
    const { startWorkspaceJobs } = await import('@/lib/workspace-jobs');
    startWorkspaceJobs();
  } catch (err) {
    console.error('[workspace] failed to start the daily emails:', err);
  }
  try {
    const { startServicesJobs } = await import('@/lib/services-jobs');
    startServicesJobs();
  } catch (err) {
    console.error('[services] failed to start the daily checks:', err);
  }
  try {
    const { startDeptAlerts } = await import('@/lib/dept-alert-jobs');
    startDeptAlerts();
  } catch (err) {
    console.error('[alerts] failed to start the department alerts:', err);
  }
  try {
    const { startPlanLinks } = await import('@/lib/it-plan-links');
    startPlanLinks();
  } catch (err) {
    console.error('[it-plan] failed to start the automatic results:', err);
  }
  try {
    const { startDailyFigures } = await import('@/lib/dept-dash/daily');
    startDailyFigures();
  } catch (err) {
    console.error('[dashboards] failed to start keeping the daily figures:', err);
  }
}
