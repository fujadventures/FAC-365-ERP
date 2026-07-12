# Fujairah Adventures ERP — Cybersecurity Policy

**Document Version:** 1.0  
**Effective Date:** July 2026  
**Approved By:** Management  
**Applicable To:** All users of the Fujairah Adventures ERP System

---

## 1. Purpose

This policy establishes the security requirements, controls, and procedures for protecting the Fujairah Adventures ERP system, its data, and its users from unauthorized access, disclosure, modification, or destruction.

---

## 2. Scope

This policy applies to:
- All employees, contractors, and third parties accessing the ERP system
- All data stored, processed, or transmitted through the ERP
- All devices and networks used to access the ERP
- All API endpoints, databases, and integrations connected to the ERP

---

## 3. Roles & Responsibilities

| Role | Responsibility |
|---|---|
| **System Administrator (IT)** | User account management, security patching, monitoring, incident response |
| **HR Department** | Onboarding/offboarding processes, password reset requests |
| **Department Managers** | Ensuring team compliance, approving access requests |
| **All Users** | Safeguarding credentials, reporting suspicious activity, enabling MFA |

---

## 4. Password Policy

| Requirement | Standard |
|---|---|
| **Minimum length** | 8 characters |
| **Complexity** | Must include uppercase, lowercase, digit, and special character |
| **Hashing algorithm** | bcrypt (12 rounds minimum) |
| **Password history** | Last 5 passwords prevented from reuse |
| **Maximum age** | 90 days (recommended change cycle) |
| **Account lockout** | After 10 failed attempts within 60 minutes (rate-limited per IP) |
| **Default passwords** | Must be changed on first login |

### Legacy hash migration
Existing SHA-256 hashes are supported for backward compatibility only. Any user logging in with a legacy hash is automatically upgraded to bcrypt upon password change.

---

## 5. Multi-Factor Authentication (MFA)

- MFA via TOTP (Time-based One-Time Password) is available to all users
- **MFA is strongly recommended for all accounts, mandatory for Manager and Super Admin roles**
- Supported authenticator apps: Google Authenticator, Microsoft Authenticator, Authy
- Backup codes (8 codes per enrollment) are provided at setup — store securely
- Lost device? Contact IT to disable MFA after identity verification

---

## 6. Access Control

### 6.1 Authentication
- Token-based authentication using HMAC-SHA256 signed tokens
- Tokens expire after 24 hours (no refresh token auto-renewal)
- Cookies use `httpOnly`, `secure`, and `sameSite: 'strict'` flags

### 6.2 Authorization
- Role-based access control (Super Admin, Manager, Employee)
- API endpoints validate token on every request
- Origin and Referer headers are validated using strict URL parsing

### 6.3 Session Management
- Sessions invalidate on server restart if `TOKEN_SECRET` uses ephemeral fallback
- Logout clears the `erp_token` cookie client-side

---

## 7. Email / SMTP Security

- SMTP credentials stored in environment variables only (never in code)
- TLS certificate verification **is enforced in production** (`rejectUnauthorized: true`)
- The email send API endpoint **requires authentication**
- Email content is sanitized to prevent HTML injection
- Branded templates use a fixed color scheme (#005172) and organization name

### Prohibited
- Sending unsolicited bulk emails through the ERP email system
- Forwarding ERP system emails to unauthorized recipients
- Disabling TLS verification in production environments

---

## 8. Application Security

### 8.1 HTTP Headers
| Header | Value |
|---|---|
| `X-Frame-Options` | `DENY` |
| `X-Content-Type-Options` | `nosniff` |
| `Strict-Transport-Security` | `max-age=31536000; includeSubDomains` |
| `Referrer-Policy` | `strict-origin-when-cross-origin` |
| `Permissions-Policy` | `camera=(), microphone=(), geolocation=()` |
| `Content-Security-Policy` | `default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' ws:; frame-ancestors 'none'; base-uri 'self'; form-action 'self'` |
| `X-Powered-By` | Disabled |

### 8.2 Input Validation
- HTML sanitization applied to all user-submitted content
- Rich text sanitization strips `<script>`, `<iframe>`, `<object>`, `<embed>`, event handlers, `javascript:`, `<style>`, `<link>`, `<meta>`, `<base>`
- API endpoints validate request body types and structure

### 8.3 Rate Limiting
- Login endpoint: 10 attempts per IP per 60-second window
- Additional rate limits applied to sensitive API routes
- Rate limit headers returned in API responses

---

## 9. Data Protection

### 9.1 Data at Rest
- Database file (`data/erp.db`) is SQLite — not encrypted at rest
- **Recommendation**: Deploy on encrypted drives (BitLocker, LUKS) at the OS level
- Sensitive data (passwords) stored as bcrypt hashes only

### 9.2 Data in Transit
- All communications over HTTPS enforced
- SMTP uses STARTTLS (port 587) with certificate verification
- Strict-Transport-Security header enforces HTTPS at browser level

### 9.3 Database Security
- All queries use parameterized statements (SQL injection prevented)
- Audit log table records all sensitive operations with timestamp and user

---

## 10. Incident Response

### Severity Levels
| Level | Definition | Response Time |
|---|---|---|
| **Critical** | Data breach, unauthorized admin access, system compromise | < 1 hour |
| **High** | Multiple failed logins, spam email abuse, MFA bypass | < 4 hours |
| **Medium** | Single account compromise, configuration drift | < 24 hours |
| **Low** | Policy violation, outdated dependencies | < 1 week |

### Procedure
1. **Identify** — Report suspected incidents to IT immediately
2. **Contain** — Revoke affected sessions, disable accounts, block IPs
3. **Eradicate** — Remove malicious access, patch vulnerabilities
4. **Recover** — Restore from backup, verify integrity
5. **Post-mortem** — Document root cause, update controls, report to management

### Contact
- **IT Department:** arshed@adventures.fujairah.ae
- **Emergency:** Contact IT Manager directly via phone

---

## 11. Audit & Monitoring

- All login attempts, failed authentications, and sensitive operations are logged
- Audit logs include: timestamp, username, action, IP address, outcome
- Logs are stored in the `audit_logs` database table
- Regular review of audit logs by IT (recommended: weekly)

---

## 12. User Onboarding & Offboarding

### Onboarding
1. HR submits account creation request via IT ticket
2. Account created with temporary password (must change on first login)
3. MFA enrollment encouraged within first week
4. User briefed on this cybersecurity policy

### Offboarding
1. HR notifies IT immediately upon termination/resignation
2. Account disabled within 1 business day
3. Active sessions revoked
4. Assigned assets reclaimed
5. Audit log reviewed for recent activity

---

## 13. Prohibited Activities

- Sharing passwords or MFA tokens with others
- Accessing data outside job function
- Attempting to bypass security controls (rate limits, MFA, auth)
- Running the ERP server without firewall rules in place
- Modifying security headers or disabling CSP
- Storing credentials in code, comments, or documentation
- Connecting to the ERP over unsecured networks without VPN

---

## 14. Compliance

This policy aligns with:
- ISO/IEC 27001:2022 (Information Security Management)
- NIST Cybersecurity Framework (Identify, Protect, Detect, Respond, Recover)
- UAE Federal Law No. 34 of 2021 (Anti-Rumors and Cybercrimes)

---

## 15. Policy Review

This policy is reviewed annually by IT and Management.  
Last review: July 2026  
Next review: July 2027

---

## 16. Acceptance

All ERP users must acknowledge this policy upon account creation and annually thereafter. Violation of this policy may result in disciplinary action, including revocation of system access.

---

*Fujairah Adventures — Management*
