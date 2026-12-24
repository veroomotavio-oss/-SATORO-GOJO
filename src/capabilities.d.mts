export type Platform = 'android' | 'ios' | 'web' | 'unknown';
export type PermissionState = 'granted' | 'denied' | 'undetermined' | 'blocked' | 'unavailable';
export type CapabilityId =
  | 'voice_wake' | 'voice_tap_to_talk' | 'spoken_briefing' | 'push_notifications'
  | 'alarm_alerts' | 'calendar' | 'file_storage' | 'customer_portal' | 'phone_call';
export type PortalView = 'demo' | 'invoice' | 'progress';
export type FileCategory = 'contract' | 'receipt' | 'photo' | 'deliverable' | 'invoice' | 'other';

export interface Blocker { code: string; ownerAction: string; detail: string }
export interface Environment {
  platform: Platform; isPhysicalDevice: boolean; nativeBuild: boolean; secureContext: boolean;
  features: Record<string, boolean>; permissions: Record<string, PermissionState>;
  backend: Record<string, boolean>; ownerApprovals: Record<string, boolean>;
}
export interface CapabilityState {
  id: CapabilityId; label: string; platform: Platform;
  state: 'ready_to_attempt' | 'partially_available' | 'blocked';
  verified: boolean; label_detail: string; permissions: Record<string, PermissionState>;
  actions: Record<string, { action: string; allowed: boolean; blockers: readonly Blocker[]; ownerAction: string | null }>;
  nextOwnerAction: string | null; deliveryClaim: false;
}
export interface GateResult {
  capabilityId: CapabilityId; action: string; platform: Platform;
  status: 'allowed' | 'blocked'; allowed: boolean;
  blockers: readonly Blocker[]; ownerAction: string | null; message: string;
  performsAction: false; deliveryClaim: false;
}
export interface CalendarEvent {
  id: string; businessId: string; title: string; startsAt: string; endsAt: string;
  timezone: string; location: string | null; notes: string | null;
  attendees: Array<{ name: string | null; email: string | null; inviteStatus: string }>;
  remindersMinutesBefore: number[];
  recurrence: { freq: string; until: string | null };
  source: string; externalRef: string | null; status: string;
  syncState: string; inviteState: string; createdAt: string; cancelledAt?: string;
}
export interface FileRecord {
  id: string; businessId: string; name: string; mimeType: string | null; sizeBytes: number;
  category: FileCategory; customerId: string | null; visibility: string;
  sha256: string | null; storageRef: string | null;
  uploadState: string; contentStored: boolean; createdAt: string; storedAt: string | null;
}
export interface PortalAccess {
  id: string; businessId: string; customerId: string; views: readonly PortalView[];
  tokenHash: string; createdAt: string; expiresAt: string;
  maxUses: number | null; useCount: number; revokedAt: string | null; lastUsedAt: string | null;
  hosted: false; linkShared: false;
}

export function sha256Hex(text: string): string;
export function hashesEqual(a: string, b: string): boolean;

export const PLATFORMS: readonly Platform[];
export const PERMISSION_STATES: readonly PermissionState[];
export const CAPABILITY_IDS: readonly CapabilityId[];
export const CAPABILITY_DEFINITIONS: readonly Array<{ id: CapabilityId; label: string; actions: readonly string[] }>;
export function getCapabilityDefinition(id: string): { id: CapabilityId; label: string; actions: readonly string[] } | null;
export function normalizeEnvironment(env?: Record<string, unknown>): Environment;
export function detectCapabilities(environment?: Record<string, unknown>, evidenceByCapability?: Record<string, unknown>): CapabilityState[];
export function getCapabilityState(environment: Record<string, unknown>, capabilityId: CapabilityId, evidence?: Record<string, unknown> | null): CapabilityState;
export function gateCapabilityAction(input: { capabilityId: CapabilityId; action: string; environment?: Record<string, unknown> }): GateResult;
export function chunkSpeechText(text: string, maxChars?: number): string[];
export function createNotificationPlan(input: Record<string, unknown>): Record<string, unknown>;

export const REMINDER_MAX_MINUTES_BEFORE: number;
export function validateCalendarEvent(event: unknown): { ok: boolean; errors: string[] };
export function createCalendarEvent(input?: Record<string, unknown>): CalendarEvent;
export function cancelCalendarEvent(event: CalendarEvent, at?: string): CalendarEvent;
export function rescheduleCalendarEvent(event: CalendarEvent, input: { startsAt: string; endsAt: string }): CalendarEvent;
export function reminderSchedule(event: CalendarEvent): Array<Record<string, unknown>>;
export function createReminder(input?: Record<string, unknown>): Record<string, unknown>;
export function dueReminders(events: CalendarEvent[], at: string, withinMinutes?: number): Array<Record<string, unknown>>;
export function findCalendarConflicts(events: CalendarEvent[]): Array<{ aId: string; bId: string }>;
export function proposeMeetingSlots(input?: Record<string, unknown>): Array<Record<string, unknown>>;
export function toICalendar(event: CalendarEvent, options?: { dtstamp?: string; prodId?: string }): string;

export const FILE_CATEGORIES: readonly FileCategory[];
export const FILE_MAX_BYTES: number;
export function sanitizeFileName(name: string): string;
export function validateFileMetadata(file: unknown, options?: { maxBytes?: number }): { ok: boolean; errors: string[] };
export function createFileRecord(input?: Record<string, unknown>): FileRecord;
export function markFileStored(record: FileRecord, input: { storageRef: string; sha256: string; storedAt?: string }): FileRecord;
export function fileAccessDecision(record: FileRecord, actor?: Record<string, unknown>): { allowed: boolean; reason: string };

export const PORTAL_VIEWS: readonly PortalView[];
export const PORTAL_TOKEN_MIN_LENGTH: number;
export const PORTAL_MAX_TTL_HOURS: number;
export function hashPortalToken(token: string): string;
export function createPortalAccess(input?: Record<string, unknown>): PortalAccess;
export function portalAccessStatus(record: PortalAccess, at?: string): 'active' | 'expired' | 'revoked' | 'exhausted' | 'invalid';
export function verifyPortalAccess(record: PortalAccess, attempt?: Record<string, unknown>): Record<string, unknown>;
export function consumePortalAccess(record: PortalAccess, attempt?: Record<string, unknown>): { decision: Record<string, unknown>; record: PortalAccess };
export function revokePortalAccess(record: PortalAccess, at?: string): PortalAccess;
export function rotatePortalAccess(record: PortalAccess, input?: Record<string, unknown>): { revoked: PortalAccess; access: PortalAccess };
export function buildPortalView(record: PortalAccess, input?: Record<string, unknown>): Record<string, unknown>;
