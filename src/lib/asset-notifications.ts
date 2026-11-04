/**
 * Asset Management Notification & Alert System
 * Extends existing ERP notification infrastructure with asset-specific alerts.
 * Supports in-app notifications, email, deduplication, and configurable rules.
 */

import type { AssetRole } from './asset-workflow';
import { triggerEmail } from './email-client';

/* ──────────────────────────────────────────────────────────────────────────
   NOTIFICATION TYPES & CATEGORIES
 ────────────────────────────────────────────────────────────────────────── */

export type AssetNotificationType =
  | 'warranty-expiring'           // Warranty expiry within threshold
  | 'warranty-expired'            // Warranty has expired
  | 'maintenance-due'             // Preventive maintenance due
  | 'maintenance-overdue'         // Preventive maintenance overdue
  | 'work-order-overdue'          // Work order past due date
  | 'approval-pending'            // New approval request
  | 'approval-overdue'            // Approval past SLA
  | 'approval-escalated'          // Approval escalated
  | 'approval-delegated'          // Approval delegated to user
  | 'approval-returned'           // Request returned for correction
  | 'approval-rejected'           // Request rejected
  | 'approval-approved'           // Request approved
  | 'asset-return-deadline'       // Asset return due
  | 'asset-return-overdue'        // Asset return overdue
  | 'inspection-upcoming'         // Inspection scheduled soon
  | 'inspection-overdue'          // Inspection past due
  | 'verification-missing'        // Asset missing from verification
  | 'verification-discrepancy'    // Physical verification discrepancy found
  | 'verification-campaign-due'   // Verification campaign starting
  | 'integration-failed'          // Asset integration (procurement/HR/IT) failed
  | 'unauthorized-attempt'        // Unauthorized transaction attempt
  | 'depreciation-failed'         // Depreciation run failed
  | 'depreciation-posted'         // Depreciation posted to GL
  | 'disposal-pending'            // Disposal awaiting approval
  | 'replacement-due'             // Asset approaching replacement age
  | 'license-expiring'            // Software license expiring
  | 'license-expired'             // Software license expired
  | 'transfer-initiated'          // Transfer initiated
  | 'transfer-approved'           // Transfer approved
  | 'transfer-rejected'           // Transfer rejected
  | 'custodian-change'            // Custodian changed
  | 'impairment-detected'         // Potential impairment detected
  | 'revaluation-due';            // Revaluation scheduled

export type NotificationPriority = 'low' | 'normal' | 'high' | 'urgent';
export type NotificationChannel = 'inapp' | 'email' | 'both';

export interface AssetNotificationRule {
  id: string;
  name: string;
  type: AssetNotificationType;
  description: string;
  enabled: boolean;
  companyId?: string;
  departmentId?: string;
  categoryId?: string;
  assetType?: string;               // 'IT' | 'Physical' | 'Financial' | 'Lease' | 'CIP'
  priority: NotificationPriority;
  channels: NotificationChannel[];
  
  // Trigger conditions
  thresholdDays?: number;           // Days before/after event
  thresholdValue?: number;          // Value threshold
  recurrence?: 'once' | 'daily' | 'weekly' | 'monthly'; // For overdue reminders
  
  // Recipients
  recipientRoles: AssetRole[];      // Roles that receive this notification
  recipientUsers?: string[];        // Specific users (overrides roles)
  escalationRoles?: AssetRole[];    // Escalation recipients
  escalationDelayHours?: number;    // Hours before escalation
  
  // Template
  subjectTemplate: string;          // Email subject template
  messageTemplate: string;          // In-app/email body template
  
  // Deduplication
  dedupeKey?: string;               // Custom dedupe key pattern
  dedupeWindowHours?: number;       // Hours to suppress duplicates
  
  // Metadata
  createdAt: string;
  updatedAt: string;
  createdBy: string;
  updatedBy: string;
}

export interface AssetNotification {
  id: string;
  ruleId: string;
  type: AssetNotificationType;
  priority: NotificationPriority;
  title: string;
  message: string;
  recipientUser: string;            // Target user
  recipientRole?: AssetRole;        // Target role (for reference)
  assetId?: string;
  assetTag?: string;
  assetName?: string;
  transactionId?: string;           // Related transaction (approval, WO, etc.)
  referenceId?: string;             // Generic reference
  referenceType?: string;           // 'approval' | 'work-order' | 'transfer' | 'verification' | 'depreciation'
  channels: NotificationChannel[];
  emailSent: boolean;
  emailSentAt?: string;
  read: boolean;
  readAt?: string;
  dismissed: boolean;
  dismissedAt?: string;
  dedupeKey: string;                // For deduplication
  metadata?: Record<string, unknown>;
  createdAt: string;
  scheduledFor?: string;            // For future-scheduled notifications
}

/* ──────────────────────────────────────────────────────────────────────────
   DEFAULT NOTIFICATION RULES
 ────────────────────────────────────────────────────────────────────────── */

export const DEFAULT_ASSET_NOTIFICATION_RULES: AssetNotificationRule[] = [
  {
    id: 'warranty-expiring-30',
    name: 'Warranty Expiring in 30 Days',
    type: 'warranty-expiring',
    description: 'Notify when asset warranty expires within 30 days',
    enabled: true,
    priority: 'normal',
    channels: ['inapp', 'email'],
    thresholdDays: 30,
    recipientRoles: ['asset-manager', 'custodian', 'it-admin'],
    subjectTemplate: 'Warranty Expiring: {{assetTag}} - {{assetName}}',
    messageTemplate: 'The warranty for asset {{assetTag}} ({{assetName}}) expires on {{warrantyEndDate}}. Please arrange renewal or replacement.',
    dedupeKey: 'warranty-expiring-{{assetId}}',
    dedupeWindowHours: 168, // 7 days
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    createdBy: 'system',
    updatedBy: 'system',
  },
  {
    id: 'warranty-expiring-7',
    name: 'Warranty Expiring in 7 Days (Urgent)',
    type: 'warranty-expiring',
    description: 'Urgent notification when asset warranty expires within 7 days',
    enabled: true,
    priority: 'urgent',
    channels: ['inapp', 'email'],
    thresholdDays: 7,
    recipientRoles: ['asset-manager', 'custodian', 'it-admin', 'asset-admin'],
    subjectTemplate: 'URGENT: Warranty Expiring in 7 Days - {{assetTag}}',
    messageTemplate: 'URGENT: The warranty for asset {{assetTag}} ({{assetName}}) expires on {{warrantyEndDate}} (in 7 days). Immediate action required.',
    dedupeKey: 'warranty-expiring-7-{{assetId}}',
    dedupeWindowHours: 24,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    createdBy: 'system',
    updatedBy: 'system',
  },
  {
    id: 'warranty-expired',
    name: 'Warranty Expired',
    type: 'warranty-expired',
    description: 'Notify when asset warranty has expired',
    enabled: true,
    priority: 'high',
    channels: ['inapp', 'email'],
    thresholdDays: 0,
    recipientRoles: ['asset-manager', 'custodian', 'it-admin'],
    subjectTemplate: 'Warranty Expired: {{assetTag}} - {{assetName}}',
    messageTemplate: 'The warranty for asset {{assetTag}} ({{assetName}}) expired on {{warrantyEndDate}}. The asset is now without warranty coverage.',
    dedupeKey: 'warranty-expired-{{assetId}}',
    dedupeWindowHours: 168,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    createdBy: 'system',
    updatedBy: 'system',
  },
  {
    id: 'maintenance-due-7',
    name: 'Preventive Maintenance Due in 7 Days',
    type: 'maintenance-due',
    description: 'Notify when preventive maintenance is due within 7 days',
    enabled: true,
    priority: 'normal',
    channels: ['inapp', 'email'],
    thresholdDays: 7,
    recipientRoles: ['maintenance-manager', 'custodian', 'asset-manager'],
    subjectTemplate: 'Maintenance Due: {{assetTag}} - {{assetName}}',
    messageTemplate: 'Preventive maintenance for asset {{assetTag}} ({{assetName}}) is due on {{nextMaintenanceDate}}. Please schedule the work order.',
    dedupeKey: 'maintenance-due-{{assetId}}',
    dedupeWindowHours: 168,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    createdBy: 'system',
    updatedBy: 'system',
  },
  {
    id: 'maintenance-overdue',
    name: 'Preventive Maintenance Overdue',
    type: 'maintenance-overdue',
    description: 'Daily reminder for overdue preventive maintenance',
    enabled: true,
    priority: 'high',
    channels: ['inapp', 'email'],
    thresholdDays: 0,
    recurrence: 'daily',
    recipientRoles: ['maintenance-manager', 'asset-manager', 'asset-admin'],
    subjectTemplate: 'OVERDUE: Maintenance Past Due - {{assetTag}}',
    messageTemplate: 'Preventive maintenance for asset {{assetTag}} ({{assetName}}) was due on {{nextMaintenanceDate}} and is now {{daysOverdue}} days overdue. Please address immediately.',
    dedupeKey: 'maintenance-overdue-{{assetId}}',
    dedupeWindowHours: 24,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    createdBy: 'system',
    updatedBy: 'system',
  },
  {
    id: 'work-order-overdue',
    name: 'Work Order Overdue',
    type: 'work-order-overdue',
    description: 'Notify when work order exceeds due date',
    enabled: true,
    priority: 'high',
    channels: ['inapp', 'email'],
    thresholdDays: 0,
    recurrence: 'daily',
    recipientRoles: ['maintenance-manager', 'asset-manager'],
    subjectTemplate: 'OVERDUE Work Order: {{workOrderId}} for {{assetTag}}',
    messageTemplate: 'Work order {{workOrderId}} for asset {{assetTag}} ({{assetName}}) was due on {{dueDate}} and is now {{daysOverdue}} days overdue. Status: {{workOrderStatus}}.',
    dedupeKey: 'work-order-overdue-{{workOrderId}}',
    dedupeWindowHours: 24,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    createdBy: 'system',
    updatedBy: 'system',
  },
  {
    id: 'approval-pending',
    name: 'Approval Request Pending',
    type: 'approval-pending',
    description: 'Notify approver when new approval request assigned',
    enabled: true,
    priority: 'normal',
    channels: ['inapp', 'email'],
    recipientRoles: ['asset-manager', 'finance-reviewer', 'it-admin', 'maintenance-manager', 'asset-admin', 'custodian', 'auditor'],
    subjectTemplate: 'Approval Required: {{transactionType}} - {{assetTag}}',
    messageTemplate: 'You have a new approval request for {{transactionType}} on asset {{assetTag}} ({{assetName}}). Please review and take action. SLA: {{slaDays}} days.',
    dedupeKey: 'approval-pending-{{transactionId}}',
    dedupeWindowHours: 168,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    createdBy: 'system',
    updatedBy: 'system',
  },
  {
    id: 'approval-overdue',
    name: 'Approval Overdue',
    type: 'approval-overdue',
    description: 'Daily reminder for overdue approvals',
    enabled: true,
    priority: 'high',
    channels: ['inapp', 'email'],
    recurrence: 'daily',
    recipientRoles: ['asset-manager', 'finance-reviewer', 'it-admin', 'maintenance-manager', 'asset-admin', 'custodian', 'auditor'],
    subjectTemplate: 'OVERDUE Approval: {{transactionType}} - {{assetTag}}',
    messageTemplate: 'Approval for {{transactionType}} on asset {{assetTag}} ({{assetName}}) is {{daysOverdue}} days past the SLA. Please take action immediately.',
    dedupeKey: 'approval-overdue-{{transactionId}}',
    dedupeWindowHours: 24,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    createdBy: 'system',
    updatedBy: 'system',
  },
  {
    id: 'approval-escalated',
    name: 'Approval Escalated',
    type: 'approval-escalated',
    description: 'Notify when approval is escalated to higher authority',
    enabled: true,
    priority: 'urgent',
    channels: ['inapp', 'email'],
    recipientRoles: ['asset-admin', 'asset-manager'],
    subjectTemplate: 'ESCALATED: {{transactionType}} - {{assetTag}}',
    messageTemplate: 'Approval for {{transactionType}} on asset {{assetTag}} ({{assetName}}) has been escalated (level {{escalationLevel}}). Reason: {{escalationReason}}.',
    dedupeKey: 'approval-escalated-{{transactionId}}-{{escalationLevel}}',
    dedupeWindowHours: 168,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    createdBy: 'system',
    updatedBy: 'system',
  },
  {
    id: 'asset-return-7',
    name: 'Asset Return Due in 7 Days',
    type: 'asset-return-deadline',
    description: 'Notify custodian/employee when asset return is due within 7 days',
    enabled: true,
    priority: 'normal',
    channels: ['inapp', 'email'],
    thresholdDays: 7,
    recipientRoles: ['custodian', 'asset-manager', 'requester'],
    subjectTemplate: 'Asset Return Due: {{assetTag}} - {{assetName}}',
    messageTemplate: 'Asset {{assetTag}} ({{assetName}}) assigned to you is due for return on {{returnDate}}. Please arrange handover.',
    dedupeKey: 'asset-return-{{assetId}}',
    dedupeWindowHours: 168,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    createdBy: 'system',
    updatedBy: 'system',
  },
  {
    id: 'asset-return-overdue',
    name: 'Asset Return Overdue',
    type: 'asset-return-overdue',
    description: 'Daily reminder for overdue asset returns',
    enabled: true,
    priority: 'high',
    channels: ['inapp', 'email'],
    recurrence: 'daily',
    recipientRoles: ['custodian', 'asset-manager', 'asset-admin'],
    subjectTemplate: 'OVERDUE Asset Return: {{assetTag}} - {{assetName}}',
    messageTemplate: 'Asset {{assetTag}} ({{assetName}}) was due for return on {{returnDate}} and is now {{daysOverdue}} days overdue. Please return immediately.',
    dedupeKey: 'asset-return-overdue-{{assetId}}',
    dedupeWindowHours: 24,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    createdBy: 'system',
    updatedBy: 'system',
  },
  {
    id: 'inspection-upcoming-7',
    name: 'Inspection Scheduled in 7 Days',
    type: 'inspection-upcoming',
    description: 'Notify when inspection is scheduled within 7 days',
    enabled: true,
    priority: 'normal',
    channels: ['inapp', 'email'],
    thresholdDays: 7,
    recipientRoles: ['auditor', 'custodian', 'asset-manager', 'maintenance-manager'],
    subjectTemplate: 'Inspection Scheduled: {{assetTag}} - {{assetName}}',
    messageTemplate: 'Inspection for asset {{assetTag}} ({{assetName}}) is scheduled for {{inspectionDate}}. Please ensure asset is accessible.',
    dedupeKey: 'inspection-upcoming-{{assetId}}-{{inspectionDate}}',
    dedupeWindowHours: 168,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    createdBy: 'system',
    updatedBy: 'system',
  },
  {
    id: 'verification-discrepancy',
    name: 'Physical Verification Discrepancy Found',
    type: 'verification-discrepancy',
    description: 'Notify when discrepancy found during physical verification',
    enabled: true,
    priority: 'high',
    channels: ['inapp', 'email'],
    recipientRoles: ['auditor', 'asset-manager', 'asset-admin', 'finance-reviewer'],
    subjectTemplate: 'Verification Discrepancy: {{assetTag}} - {{discrepancyType}}',
    messageTemplate: 'A discrepancy was found during physical verification of asset {{assetTag}} ({{assetName}}). Type: {{discrepancyType}}. Details: {{discrepancyDetails}}. Please review and resolve.',
    dedupeKey: 'verification-discrepancy-{{verificationId}}-{{assetId}}',
    dedupeWindowHours: 168,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    createdBy: 'system',
    updatedBy: 'system',
  },
  {
    id: 'depreciation-failed',
    name: 'Depreciation Run Failed',
    type: 'depreciation-failed',
    description: 'Notify finance when depreciation run fails',
    enabled: true,
    priority: 'urgent',
    channels: ['inapp', 'email'],
    recipientRoles: ['finance-reviewer', 'asset-admin', 'asset-manager'],
    subjectTemplate: 'DEPRECIATION FAILED: {{runId}}',
    messageTemplate: 'Depreciation run {{runId}} for period {{periodStart}} to {{periodEnd}} failed. Error: {{errorMessage}}. Please investigate.',
    dedupeKey: 'depreciation-failed-{{runId}}',
    dedupeWindowHours: 168,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    createdBy: 'system',
    updatedBy: 'system',
  },
  {
    id: 'depreciation-posted',
    name: 'Depreciation Posted to GL',
    type: 'depreciation-posted',
    description: 'Confirm depreciation posted to general ledger',
    enabled: true,
    priority: 'low',
    channels: ['inapp'],
    recipientRoles: ['finance-reviewer', 'asset-admin'],
    subjectTemplate: 'Depreciation Posted: {{runId}}',
    messageTemplate: 'Depreciation run {{runId}} for period {{periodStart}} to {{periodEnd}} has been posted to GL. Total: {{totalAmount}} {{currency}}. Journal: {{journalEntryId}}.',
    dedupeKey: 'depreciation-posted-{{runId}}',
    dedupeWindowHours: 168,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    createdBy: 'system',
    updatedBy: 'system',
  },
  {
    id: 'replacement-due-90',
    name: 'Asset Replacement Due in 90 Days',
    type: 'replacement-due',
    description: 'Notify when asset approaches end of useful life (90 days)',
    enabled: true,
    priority: 'normal',
    channels: ['inapp', 'email'],
    thresholdDays: 90,
    recipientRoles: ['asset-manager', 'asset-admin', 'finance-reviewer'],
    subjectTemplate: 'Replacement Planning: {{assetTag}} - {{assetName}}',
    messageTemplate: 'Asset {{assetTag}} ({{assetName}}) reaches end of useful life on {{replacementDueDate}} (in 90 days). Please plan for replacement or life extension.',
    dedupeKey: 'replacement-due-{{assetId}}',
    dedupeWindowHours: 168,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    createdBy: 'system',
    updatedBy: 'system',
  },
  {
    id: 'license-expiring-30',
    name: 'Software License Expiring in 30 Days',
    type: 'license-expiring',
    description: 'Notify when software license expires within 30 days',
    enabled: true,
    priority: 'normal',
    channels: ['inapp', 'email'],
    thresholdDays: 30,
    recipientRoles: ['it-admin', 'asset-manager', 'custodian'],
    subjectTemplate: 'License Expiring: {{licenseName}} for {{assetTag}}',
    messageTemplate: 'Software license "{{licenseName}}" for asset {{assetTag}} ({{assetName}}) expires on {{licenseExpiryDate}}. Please renew or reallocate.',
    dedupeKey: 'license-expiring-{{assetId}}-{{licenseId}}',
    dedupeWindowHours: 168,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    createdBy: 'system',
    updatedBy: 'system',
  },
  {
    id: 'transfer-initiated',
    name: 'Asset Transfer Initiated',
    type: 'transfer-initiated',
    description: 'Notify when asset transfer is initiated',
    enabled: true,
    priority: 'normal',
    channels: ['inapp', 'email'],
    recipientRoles: ['asset-manager', 'custodian', 'asset-admin'],
    subjectTemplate: 'Transfer Initiated: {{assetTag}} - {{assetName}}',
    messageTemplate: 'Transfer of asset {{assetTag}} ({{assetName}}) from {{fromLocation}}/{{fromCustodian}} to {{toLocation}}/{{toCustodian}} has been initiated by {{initiatedBy}}. Effective: {{effectiveDate}}.',
    dedupeKey: 'transfer-initiated-{{transferId}}',
    dedupeWindowHours: 168,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    createdBy: 'system',
    updatedBy: 'system',
  },
  {
    id: 'custodian-change',
    name: 'Asset Custodian Changed',
    type: 'custodian-change',
    description: 'Notify when asset custodian is changed',
    enabled: true,
    priority: 'normal',
    channels: ['inapp', 'email'],
    recipientRoles: ['asset-manager', 'custodian', 'asset-admin'],
    subjectTemplate: 'Custodian Changed: {{assetTag}} - {{assetName}}',
    messageTemplate: 'Custodian for asset {{assetTag}} ({{assetName}}) changed from {{oldCustodian}} to {{newCustodian}}. Effective: {{effectiveDate}}.',
    dedupeKey: 'custodian-change-{{assetId}}',
    dedupeWindowHours: 168,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    createdBy: 'system',
    updatedBy: 'system',
  },
];

/* ──────────────────────────────────────────────────────────────────────────
   NOTIFICATION ENGINE
 ────────────────────────────────────────────────────────────────────────── */

export interface NotificationEngineConfig {
  rules: AssetNotificationRule[];
  defaultDedupeWindowHours: number;
  maxRetentionDays: number;
  batchSize: number;
}

const DEFAULT_CONFIG: NotificationEngineConfig = {
  rules: DEFAULT_ASSET_NOTIFICATION_RULES,
  defaultDedupeWindowHours: 24,
  maxRetentionDays: 90,
  batchSize: 100,
};

export class AssetNotificationEngine {
  private config: NotificationEngineConfig;
  private notifications: AssetNotification[] = [];
  private sentDedupeKeys: Map<string, number> = new Map(); // dedupeKey -> timestamp

  constructor(config: Partial<NotificationEngineConfig> = {}) {
    this.config = { ...DEFAULT_CONFIG, ...config };
  }

  /** Load notifications from storage (server-side) */
  loadNotifications(notifications: AssetNotification[]): void {
    this.notifications = notifications;
    // Rebuild dedupe cache
    this.sentDedupeKeys.clear();
    for (const n of notifications) {
      if (n.dedupeKey) {
        this.sentDedupeKeys.set(n.dedupeKey, new Date(n.createdAt).getTime());
      }
    }
  }

  /** Get all notifications for a user */
  getNotificationsForUser(user: string, opts?: { unreadOnly?: boolean; limit?: number }): AssetNotification[] {
    let result = this.notifications.filter(n => n.recipientUser === user);
    if (opts?.unreadOnly) result = result.filter(n => !n.read);
    result.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    if (opts?.limit) result = result.slice(0, opts.limit);
    return result;
  }

  /** Mark notification as read */
  markRead(notificationId: string, user: string): boolean {
    const n = this.notifications.find(n => n.id === notificationId && n.recipientUser === user);
    if (n && !n.read) {
      n.read = true;
      n.readAt = new Date().toISOString();
      return true;
    }
    return false;
  }

  /** Mark all as read for user */
  markAllRead(user: string): number {
    let count = 0;
    for (const n of this.notifications) {
      if (n.recipientUser === user && !n.read) {
        n.read = true;
        n.readAt = new Date().toISOString();
        count++;
      }
    }
    return count;
  }

  /** Dismiss notification */
  dismiss(notificationId: string, user: string): boolean {
    const n = this.notifications.find(n => n.id === notificationId && n.recipientUser === user);
    if (n && !n.dismissed) {
      n.dismissed = true;
      n.dismissedAt = new Date().toISOString();
      return true;
    }
    return false;
  }

  /** Check if dedupe key is within suppression window */
  private isDeduped(dedupeKey: string, windowHours: number): boolean {
    const lastSent = this.sentDedupeKeys.get(dedupeKey);
    if (!lastSent) return false;
    const now = Date.now();
    return (now - lastSent) < windowHours * 60 * 60 * 1000;
  }

  /** Record dedupe key as sent */
  private recordDedupe(dedupeKey: string): void {
    this.sentDedupeKeys.set(dedupeKey, Date.now());
  }

  /** Render template with variables */
  private renderTemplate(template: string, vars: Record<string, string>): string {
    return template.replace(/\{\{(\w+)\}\}/g, (_, key) => vars[key] || `{{${key}}}`);
  }

  /** Create notification from rule and context */
  private createNotification(
    rule: AssetNotificationRule,
    context: Record<string, string>,
    recipientUser: string,
    recipientRole?: AssetRole
  ): AssetNotification {
    const dedupeKey = this.renderTemplate(rule.dedupeKey || `{{type}}-{{assetId}}`, context);
    
    return {
      id: `NOTIF-${Date.now()}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`,
      ruleId: rule.id,
      type: rule.type,
      priority: rule.priority,
      title: this.renderTemplate(rule.subjectTemplate, context),
      message: this.renderTemplate(rule.messageTemplate, context),
      recipientUser,
      recipientRole,
      assetId: context.assetId,
      assetTag: context.assetTag,
      assetName: context.assetName,
      transactionId: context.transactionId,
      referenceId: context.referenceId,
      referenceType: context.referenceType,
      channels: rule.channels,
      emailSent: false,
      read: false,
      dismissed: false,
      dedupeKey,
      metadata: { ...context },
      createdAt: new Date().toISOString(),
    };
  }

  /** Main entry point: trigger notifications for an event */
  async trigger(
    type: AssetNotificationType,
    context: Record<string, string>,
    targetUsers?: string[]  // If provided, override role-based recipients
  ): Promise<AssetNotification[]> {
    const matchingRules = this.config.rules.filter(r => r.enabled && r.type === type);
    if (!matchingRules.length) return [];

    const created: AssetNotification[] = [];

    for (const rule of matchingRules) {
      // Determine recipients
      let recipients: { user: string; role?: AssetRole }[] = [];
      
      if (targetUsers?.length) {
        recipients = targetUsers.map(u => ({ user: u }));
      } else {
        // In real implementation, resolve roles to actual users from HR/employee data
        // For now, we'll use the role as recipient identifier
        for (const role of rule.recipientRoles) {
          recipients.push({ user: role, role });
        }
        if (rule.recipientUsers?.length) {
          for (const user of rule.recipientUsers) {
            if (!recipients.some(r => r.user === user)) {
              recipients.push({ user, role: undefined });
            }
          }
        }
      }

      // Create notifications for each recipient
      for (const { user, role } of recipients) {
        const dedupeKey = this.renderTemplate(rule.dedupeKey || `{{type}}-{{assetId}}`, context);
        const windowHours = rule.dedupeWindowHours || this.config.defaultDedupeWindowHours;
        
        // Check deduplication
        if (this.isDeduped(dedupeKey, windowHours)) {
          continue; // Skip duplicate
        }

        const notification = this.createNotification(rule, context, user, role);
        this.notifications.unshift(notification);
        this.recordDedupe(dedupeKey);
        created.push(notification);

        // Send email if configured
        if (rule.channels.includes('email') || rule.channels.includes('both')) {
          await this.sendEmailNotification(notification);
        }
      }
    }

    return created;
  }

  /** Send email notification */
  private async sendEmailNotification(notification: AssetNotification): Promise<void> {
    try {
      // In real implementation, look up user email from employee/user directory
      const userEmail = await this.resolveUserEmail(notification.recipientUser);
      if (!userEmail) return;

      await triggerEmail({
        to: [userEmail],
        subject: notification.title,
        html: this.formatEmailHtml(notification),
      });
      
      notification.emailSent = true;
      notification.emailSentAt = new Date().toISOString();
    } catch (err) {
      console.warn('Failed to send email notification:', err);
    }
  }

  /** Resolve user email (placeholder - integrate with HR/employee directory) */
  private async resolveUserEmail(user: string): Promise<string | null> {
    // TODO: Integrate with employee directory API
    // For now, return mock email for known roles
    const roleEmails: Record<string, string> = {
      'asset-admin': 'asset-admin@company.com',
      'asset-manager': 'asset-manager@company.com',
      'finance-reviewer': 'finance@company.com',
      'it-admin': 'it@company.com',
      'maintenance-manager': 'maintenance@company.com',
      'custodian': 'custodian@company.com',
      'auditor': 'audit@company.com',
    };
    return roleEmails[user] || null;
  }

  /** Format email HTML */
  private formatEmailHtml(notification: AssetNotification): string {
    return `
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="utf-8">
        <style>
          body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
          .container { max-width: 600px; margin: 0 auto; padding: 20px; }
          .header { background: #005172; color: white; padding: 20px; border-radius: 8px 8px 0 0; }
          .content { background: #f8fafc; padding: 20px; border-radius: 0 0 8px 8px; }
          .badge { display: inline-block; padding: 4px 12px; border-radius: 16px; font-size: 12px; font-weight: bold; }
          .badge-urgent { background: #fee2e2; color: #dc2626; }
          .badge-high { background: #fef3c7; color: #d97706; }
          .badge-normal { background: #dbeafe; color: #2563eb; }
          .badge-low { background: #f1f5f9; color: #64748b; }
          .footer { margin-top: 20px; padding-top: 20px; border-top: 1px solid #e2e8f0; font-size: 12px; color: #64748b; }
        </style>
      </head>
      <body>
        <div class="container">
          <div class="header">
            <h1 style="margin: 0;">${notification.title}</h1>
          </div>
          <div class="content">
            <p>${notification.message}</p>
            ${notification.assetTag ? `<p><strong>Asset:</strong> ${notification.assetTag} - ${notification.assetName || ''}</p>` : ''}
            ${notification.transactionId ? `<p><strong>Reference:</strong> ${notification.transactionId}</p>` : ''}
            <p><span class="badge badge-${notification.priority}">${notification.priority.toUpperCase()}</span></p>
          </div>
          <div class="footer">
            <p>This is an automated notification from the Asset Management System.</p>
            <p>Please do not reply to this email.</p>
          </div>
        </div>
      </body>
      </html>
    `;
  }

  /** Process scheduled/recurring notifications (called by cron) */
  async processScheduled(assets: any[], workOrders: any[], approvals: any[], verifications: any[]): Promise<number> {
    let created = 0;
    const now = new Date();

    // Check warranty expiries
    for (const asset of assets) {
      if (asset.warrantyEndDate) {
        const expiry = new Date(asset.warrantyEndDate);
        const diffDays = Math.ceil((expiry.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
        
        if (diffDays === 30 || diffDays === 7 || diffDays === 1) {
          created += (await this.trigger('warranty-expiring', {
            assetId: asset.id,
            assetTag: asset.assetNo || asset.assetTag || asset.id,
            assetName: asset.name,
            warrantyEndDate: asset.warrantyEndDate,
            daysUntilExpiry: String(diffDays),
          })).length;
        } else if (diffDays < 0 && diffDays > -7) {
          created += (await this.trigger('warranty-expired', {
            assetId: asset.id,
            assetTag: asset.assetNo || asset.assetTag || asset.id,
            assetName: asset.name,
            warrantyEndDate: asset.warrantyEndDate,
            daysOverdue: String(Math.abs(diffDays)),
          })).length;
        }
      }

      // Check replacement due
      if (asset.replacementDueDate) {
        const due = new Date(asset.replacementDueDate);
        const diffDays = Math.ceil((due.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
        if (diffDays === 90 || diffDays === 30) {
          created += (await this.trigger('replacement-due', {
            assetId: asset.id,
            assetTag: asset.assetNo || asset.assetTag || asset.id,
            assetName: asset.name,
            replacementDueDate: asset.replacementDueDate,
            daysUntilDue: String(diffDays),
          })).length;
        }
      }
    }

    // Check maintenance due/overdue
    for (const asset of assets) {
      if (asset.nextMaintenanceDate) {
        const due = new Date(asset.nextMaintenanceDate);
        const diffDays = Math.ceil((due.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
        
        if (diffDays === 7 || diffDays === 1) {
          created += (await this.trigger('maintenance-due', {
            assetId: asset.id,
            assetTag: asset.assetNo || asset.assetTag || asset.id,
            assetName: asset.name,
            nextMaintenanceDate: asset.nextMaintenanceDate,
            daysUntilDue: String(diffDays),
          })).length;
        } else if (diffDays < 0) {
          created += (await this.trigger('maintenance-overdue', {
            assetId: asset.id,
            assetTag: asset.assetNo || asset.assetTag || asset.id,
            assetName: asset.name,
            nextMaintenanceDate: asset.nextMaintenanceDate,
            daysOverdue: String(Math.abs(diffDays)),
          })).length;
        }
      }
    }

    // Check work orders
    for (const wo of workOrders) {
      if (wo.dueDate && wo.status !== 'Completed' && wo.status !== 'Cancelled') {
        const due = new Date(wo.dueDate);
        const diffDays = Math.ceil((due.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
        if (diffDays < 0) {
          created += (await this.trigger('work-order-overdue', {
            assetId: wo.assetId,
            assetTag: wo.assetTag,
            assetName: wo.assetName,
            workOrderId: wo.id,
            dueDate: wo.dueDate,
            daysOverdue: String(Math.abs(diffDays)),
            workOrderStatus: wo.status,
          })).length;
        }
      }
    }

    // Check approvals overdue
    for (const approval of approvals) {
      if (approval.approverDueDate && approval.status === 'Pending') {
        const due = new Date(approval.approverDueDate);
        if (due < now) {
          const diffDays = Math.ceil((now.getTime() - due.getTime()) / (1000 * 60 * 60 * 24));
          created += (await this.trigger('approval-overdue', {
            assetId: approval.assetId,
            assetTag: approval.assetTag,
            assetName: approval.assetName,
            transactionId: approval.id,
            transactionType: approval.type,
            slaDays: String(approval.slaDays || 0),
            daysOverdue: String(diffDays),
          })).length;
        }
      }
    }

    return created;
  }

  /** Cleanup old notifications */
  cleanup(): number {
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - this.config.maxRetentionDays);
    const initialLength = this.notifications.length;
    this.notifications = this.notifications.filter(n => 
      new Date(n.createdAt) > cutoff || !n.read
    );
    return initialLength - this.notifications.length;
  }

  /** Get all notifications (for admin) */
  getAll(): AssetNotification[] {
    return [...this.notifications].sort((a, b) => 
      new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }

  /** Get notification statistics */
  getStats(): { total: number; unread: number; byType: Record<string, number>; byPriority: Record<string, number> } {
    const byType: Record<string, number> = {};
    const byPriority: Record<string, number> = {};
    let unread = 0;
    
    for (const n of this.notifications) {
      byType[n.type] = (byType[n.type] || 0) + 1;
      byPriority[n.priority] = (byPriority[n.priority] || 0) + 1;
      if (!n.read) unread++;
    }
    
    return { total: this.notifications.length, unread, byType, byPriority };
  }
}

/* ──────────────────────────────────────────────────────────────────────────
   SERVER-SIDE CRON JOB HELPER
 ────────────────────────────────────────────────────────────────────────── */

export async function runAssetNotificationCron(
  engine: AssetNotificationEngine,
  getAssets: () => Promise<any[]>,
  getWorkOrders: () => Promise<any[]>,
  getApprovals: () => Promise<any[]>,
  getVerifications: () => Promise<any[]>
): Promise<{ processed: number; created: number; errors: string[] }> {
  const errors: string[] = [];
  let created = 0;

  try {
    const [assets, workOrders, approvals, verifications] = await Promise.all([
      getAssets().catch(e => { errors.push(`Assets: ${e.message}`); return []; }),
      getWorkOrders().catch(e => { errors.push(`WorkOrders: ${e.message}`); return []; }),
      getApprovals().catch(e => { errors.push(`Approvals: ${e.message}`); return []; }),
      getVerifications().catch(e => { errors.push(`Verifications: ${e.message}`); return []; }),
    ]);

    created = await engine.processScheduled(assets, workOrders, approvals, verifications);
  } catch (e) {
    errors.push(`Cron error: ${(e as Error).message}`);
  }

  // Cleanup old notifications
  const cleaned = engine.cleanup();

  return { processed: created + cleaned, created, errors };
}