import { PublicClientApplication, type Configuration, type AccountInfo } from '@azure/msal-browser';

const MSAL_CONFIG_KEY = 'm365_msal_config';
const ACCOUNT_KEY = 'm365_account';

export interface M365Config {
  clientId: string;
  tenantId: string;
  enabled: boolean;
}

export function getM365Config(): M365Config {
  try {
    const raw = localStorage.getItem(MSAL_CONFIG_KEY);
    if (raw) return JSON.parse(raw) as M365Config;
  } catch {}
  return { clientId: '', tenantId: '', enabled: false };
}

export function saveM365Config(cfg: M365Config) {
  localStorage.setItem(MSAL_CONFIG_KEY, JSON.stringify(cfg));
}

export function clearM365Config() {
  localStorage.removeItem(MSAL_CONFIG_KEY);
  localStorage.removeItem(ACCOUNT_KEY);
}

let _pca: PublicClientApplication | null = null;

function getPCA(): PublicClientApplication | null {
  const cfg = getM365Config();
  if (!cfg.enabled || !cfg.clientId) return null;
  if (_pca) return _pca;
  const msalConfig: Configuration = {
    auth: {
      clientId: cfg.clientId,
      authority: cfg.tenantId
        ? `https://login.microsoftonline.com/${cfg.tenantId}`
        : 'https://login.microsoftonline.com/common',
      redirectUri: window.location.origin,
    },
    cache: { cacheLocation: 'localStorage' },
  };
  _pca = new PublicClientApplication(msalConfig);
  return _pca;
}

export async function signInToMicrosoft365(): Promise<AccountInfo | null> {
  const pca = getPCA();
  if (!pca) return null;
  try {
    const res = await pca.loginPopup({
      scopes: ['openid', 'profile', 'email', 'Mail.ReadWrite', 'User.Read'],
      prompt: 'select_account',
    });
    if (res.account) {
      localStorage.setItem(ACCOUNT_KEY, JSON.stringify(res.account));
      return res.account;
    }
    return null;
  } catch {
    return null;
  }
}

export function getSavedAccount(): AccountInfo | null {
  try {
    const raw = localStorage.getItem(ACCOUNT_KEY);
    if (raw) return JSON.parse(raw) as AccountInfo;
  } catch {}
  return null;
}

export function signOutFromMicrosoft365() {
  const pca = getPCA();
  if (pca) {
    const account = getSavedAccount();
    if (account) pca.logoutPopup({ account });
  }
  localStorage.removeItem(ACCOUNT_KEY);
  _pca = null;
}

async function getAccessToken(): Promise<string | null> {
  const pca = getPCA();
  if (!pca) return null;
  const account = getSavedAccount();
  if (!account) return null;
  try {
    const res = await pca.acquireTokenSilent({
      scopes: ['Mail.ReadWrite', 'User.Read'],
      account,
    });
    return res.accessToken;
  } catch {
    try {
      const res = await pca.acquireTokenPopup({
        scopes: ['Mail.ReadWrite', 'User.Read'],
        account,
      });
      return res.accessToken;
    } catch {
      return null;
    }
  }
}

export async function createDraftWithAttachment(
  to: string,
  cc: string,
  bcc: string,
  subject: string,
  bodyText: string,
  pdfBase64: string,
  pdfFileName: string,
): Promise<string | null> {
  const token = await getAccessToken();
  if (!token) return null;

  const recipients = to.split(/[;,]/).map(s => ({ emailAddress: { address: s.trim() } })).filter(x => x.emailAddress.address);
  const ccRecipients = cc.split(/[;,]/).map(s => ({ emailAddress: { address: s.trim() } })).filter(x => x.emailAddress.address);
  const bccRecipients = bcc.split(/[;,]/).map(s => ({ emailAddress: { address: s.trim() } })).filter(x => x.emailAddress.address);

  const message: Record<string, any> = {
    subject: subject || 'Letter',
    toRecipients: recipients,
    ccRecipients: ccRecipients.length > 0 ? ccRecipients : undefined,
    bccRecipients: bccRecipients.length > 0 ? bccRecipients : undefined,
    attachments: [
      {
        '@odata.type': '#microsoft.graph.fileAttachment',
        name: pdfFileName,
        contentType: 'application/pdf',
        contentBytes: pdfBase64,
      },
    ],
  };
  if (bodyText) {
    message.body = { contentType: 'text', content: bodyText };
  }

  try {
    const res = await fetch('https://graph.microsoft.com/v1.0/me/messages', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(message),
    });
    const data = await res.json();
    if (!res.ok) {
      console.error('Graph API error:', data);
      return null;
    }
    return data.id || null;
  } catch (err) {
    console.error('Graph API request failed:', err);
    return null;
  }
}

export function openOutlookWebDraft(draftId: string) {
  const cfg = getM365Config();
  const base = cfg.tenantId
    ? `https://outlook.cloud.microsoft/mail/deeplink/compose/draft/${draftId}`
    : `https://outlook.cloud.microsoft/mail/deeplink/compose/draft/${draftId}`;
  window.open(base, '_blank');
}

export function openOutlookWebCompose(to: string, cc: string, bcc: string, subject: string, body: string) {
  const params = new URLSearchParams();
  if (to) params.set('to', to);
  if (cc) params.set('cc', cc);
  if (bcc) params.set('bcc', bcc);
  if (subject) params.set('subject', subject);
  if (body) params.set('body', body);
  window.open(`https://outlook.cloud.microsoft/mail/deeplink/compose?${params.toString()}`, '_blank');
}

export function isM365Configured(): boolean {
  const cfg = getM365Config();
  return cfg.enabled && !!cfg.clientId;
}
