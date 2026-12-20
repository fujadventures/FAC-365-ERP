const failedLoginAttempts = new Map<string, { count: number; firstAttempt: number; alerted: boolean }>();
const ALERT_THRESHOLD = 5;
const ALERT_WINDOW_MS = 3600000;

export function recordFailedLogin(username: string, ip: string): void {
  const key = `${username}:${ip}`;
  const now = Date.now();
  let entry = failedLoginAttempts.get(key);

  if (!entry || now - entry.firstAttempt > ALERT_WINDOW_MS) {
    entry = { count: 1, firstAttempt: now, alerted: false };
    failedLoginAttempts.set(key, entry);
    return;
  }

  entry.count++;

  if (entry.count >= ALERT_THRESHOLD && !entry.alerted) {
    entry.alerted = true;
    triggerAlert(username, ip, entry.count).catch(() => {});
  }
}

async function triggerAlert(username: string, ip: string, attempts: number): Promise<void> {
  try {
    const { sendEmail, isEmailConfigured } = await import('./email');
    const { USERS } = await import('@/data/users');
    if (!isEmailConfigured()) return;

    const admins = USERS.filter(u => u.role === 'Super Admin' || u.role === 'Manager').map(u => u.email).filter(Boolean) as string[];

    const html = `<!DOCTYPE html><html><head><meta charset="UTF-8"><style>
      body { font-family: 'Segoe UI', Arial, sans-serif; background: #faf9f4; padding: 20px; }
      .container { max-width: 600px; margin: 0 auto; background: white; border-radius: 8px; overflow: hidden; box-shadow: 0 2px 8px rgba(0,0,0,0.1); }
      .header { background: #cf3f34; color: white; padding: 24px; text-align: center; }
      .header h1 { margin: 0; font-size: 20px; }
      .body { padding: 24px; }
      .detail { background: #fef2f0; border-left: 4px solid #cf3f34; padding: 12px 16px; margin: 12px 0; font-family: monospace; }
      .footer { padding: 16px 24px; background: #f6f4ef; font-size: 12px; color: #5c7787; text-align: center; }
    </style></head><body>
    <div class="container">
      <div class="header"><h1>Security Alert: Failed Login Attempts</h1></div>
      <div class="body">
        <p><strong>Multiple failed login attempts detected.</strong></p>
        <div class="detail">
          <strong>Username:</strong> ${escapeHtml(username)}<br>
          <strong>IP Address:</strong> ${escapeHtml(ip)}<br>
          <strong>Failed Attempts:</strong> ${attempts}<br>
          <strong>Time Window:</strong> Last 60 minutes
        </div>
        <p>If this was not authorized, investigate immediately. Consider:
          <ul>
            <li>Checking if the user account is compromised</li>
            <li>Temporarily disabling the account</li>
            <li>Reviewing audit logs for suspicious activity</li>
          </ul>
        </p>
      </div>
      <div class="footer">Fujairah Adventures ERP — Security Monitoring</div>
    </div></body></html>`;

    if (admins.length) {
      await sendEmail({
        to: admins,
        subject: `Security Alert: Failed Login - ${username}`,
        html,
      });
    }
  } catch {
    // Silently fail - alerting is best effort
  }
}

function escapeHtml(str: string): string {
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
