/** Backend API contracts (MoodyBlues_Backend: *Contracts.cs). camelCase JSON. */

/** The signed-in user: the answer of register, login and /auth/me. */
export interface UserResponse {
  userId: string;
  email: string;
  /** The role as the server holds it (GET /auth/me reads it from the database). */
  isAdmin: boolean;
}

/** POST /auth/login for an admin with the right password: 202, no cookies yet; an 8-digit code was emailed. */
export interface LoginOtpResponse {
  otpRequired: true;
  email: string;
  resendAfterSeconds: number;
}

/** POST /auth/password/reset for an admin account: the password changed but no session was started; sign in again. */
export interface SignInRequiredResponse {
  signInRequired: true;
  email: string;
}

/** A code was emailed (registration or password reset); the account is not signed in yet. */
export interface PendingVerificationResponse {
  email: string;
  /** The server's resend cooldown: another code cannot be requested before this many seconds pass. */
  resendAfterSeconds: number;
}

export interface ProjectSummary {
  id: string;
  name: string;
  createdAtUtc: string;
  sceneCount: number;
  /** Identifies the active record key ("mbr_" + 6 chars). */
  recordKeyPrefix: string;
  recordKeyCreatedAtUtc: string;
  /** Identifies the active upload key ("mbu_" + 6 chars). */
  uploadKeyPrefix: string;
  uploadKeyCreatedAtUtc: string;
  recordingPaused: boolean;
}

/** POST /api/projects/{id}/record-key or /upload-key: a new key. The previous one stopped working. */
export interface RotatedKeyResponse {
  connectionString: string;
  keyPrefix: string;
  keyCreatedAtUtc: string;
}

/**
 * A limit of 0 means unlimited. "Today" is the rolling last 24 hours. Everything is per account (all its projects
 * together) except `projectStorageUsedBytes`, this project's own share of the account's storage.
 */
export interface ProjectUsage {
  storageUsedBytes: number;
  storageLimitBytes: number;
  projectStorageUsedBytes: number;
  recordingSessions: number;
  concurrentSessionsLimit: number;
  sessionsToday: number;
  sessionsPerDayLimit: number;
  recordedBytesToday: number;
  recordedBytesPerDayLimit: number;
  projects: number;
  projectsLimit: number;
}

/** PUT /api/projects/{id}/recording. */
export interface RecordingStateResponse {
  recordingPaused: boolean;
}

export type SceneProcessingStatus = 'Pending' | 'Processing' | 'Ready' | 'Failed';

/** A scene in a project's list: its current version. */
export interface ProjectScene {
  sceneId: string;
  displayName: string | null;
  /** The scene's name in Unity, read from the export; null until one has been read. */
  unityName: string | null;
  updatedAtUtc: string;
  latestHash: string;
  sizeBytes: number;
  processingStatus: SceneProcessingStatus;
  currentVersion: number;
}

export interface ProjectDetail {
  id: string;
  name: string;
  createdAtUtc: string;
  scenes: ProjectScene[];
  recordKeyPrefix: string;
  recordKeyCreatedAtUtc: string;
  uploadKeyPrefix: string;
  uploadKeyCreatedAtUtc: string;
  /**
   * What the user pastes into Unity's settings (`https://mbr_...@host`). Null only when the server
   * cannot decrypt the stored key (its secret changed); rotating gives a new one.
   */
  recordConnectionString: string | null;
  /** The Editor's upload key (`https://mbu_...@host`); null under the same condition. */
  uploadConnectionString: string | null;
  recordingPaused: boolean;
  usage: ProjectUsage;
  /** The template a recording's share settings start from when it is first made public. Null: the built-in default. */
  shareDefaults: unknown;
}

export interface SceneVersion {
  version: number;
  hash: string;
  uploadedAtUtc: string;
  isCurrent: boolean;
  sizeBytes: number;
  processingStatus: SceneProcessingStatus;
  errorMessage: string | null;
  trackedObjectCount: number;
  sessionCount: number;
  sessionBytes: number;
}

export interface SceneDetail {
  projectId: string;
  sceneId: string;
  displayName: string | null;
  /** The scene's name in Unity, read from the export; null until one has been read. */
  unityName: string | null;
  createdAtUtc: string;
  updatedAtUtc: string;
  current: SceneVersion | null;
  archived: SceneVersion[];
  awaitingSceneSessionCount: number;
  totalBytes: number;
}

export interface DeleteResponse {
  deletedVersions: number;
  deletedSessions: number;
  freedBytes: number;
}

/** What the Unity client says about a recording, set at the handshake. Every field is optional there; the lists are never null. */
export interface SessionMetadata {
  buildVersion: string | null;
  platform: string | null;
  unityVersion: string | null;
  label: string | null;
  tags: string[];
}

export type SessionStatus = 'Recording' | 'Queued' | 'Compiling' | 'Ready' | 'Failed' | 'WaitingForScene';

/**
 * The shape of a session over time, computed by the backend when it compiles the replay. Every
 * position is a fraction of the session, 0 to 1.
 */
export interface SessionActivity {
  /** Keyframe activity per equal time bucket (48), 0 to 1. */
  bins: number[];
  errors: number[];
  warnings: number[];
  spawns: number[];
  /** [start, end] spans with no data. */
  gaps: [number, number][];
}

export interface SessionSummary {
  id: string;
  sceneId: string;
  sceneHash: string;
  createdAtUtc: string;
  status: SessionStatus;
  endedCleanly: boolean;
  durationSeconds: number;
  objectCount: number;
  spawnCount: number;
  keyframeCount: number;
  replaySizeBytes: number;
  rawLogSizeBytes: number;
  /** Null while the version it was recorded in has not been uploaded. */
  sceneVersion: number | null;
  errorMessage: string | null;
  infoLogCount: number;
  warningLogCount: number;
  errorLogCount: number;
  /** Null until the replay is built. */
  activity: SessionActivity | null;
  isPublic: boolean;
  shareToken: string | null;
  /** When the public link stops working; null: never. A past time means the link is already dead although `isPublic` is still true. */
  shareExpiresAtUtc: string | null;
  /** Kept: exempt from the retention job. */
  pinned: boolean;
  /** When the retention job deletes the session; null when retention is off, the session is pinned, or it is not Ready/Failed. */
  deleteAfterUtc: string | null;
  metadata: SessionMetadata;
}

/** What a session's detail holds for anyone who may see it: an owner, or a visitor of its share link. */
export interface SharedSessionDetail {
  id: string;
  sceneId: string;
  sceneHash: string;
  createdAtUtc: string;
  lastActivityUtc: string;
  status: SessionStatus;
  endedCleanly: boolean;
  connectionCount: number;
  durationSeconds: number;
  objectCount: number;
  spawnCount: number;
  keyframeCount: number;
  replaySizeBytes: number;
  rawLogSizeBytes: number;
  deltaPromotions: number;
  hardClamps: number;
  droppedEvents: number;
  rotationWidenings: number;
  compiledAtUtc: string | null;
  errorMessage: string | null;
  infoLogCount: number;
  warningLogCount: number;
  errorLogCount: number;
  /** Null until the replay is built. */
  activity: SessionActivity | null;
  metadata: SessionMetadata;
}

/** An owner's view of a session: the shared fields, and its project and sharing state. */
export interface SessionDetail extends SharedSessionDetail {
  compilerVersion: number;
  projectId: string;
  isPublic: boolean;
  shareToken: string | null;
  shareExpiresAtUtc: string | null;
  pinned: boolean;
  deleteAfterUtc: string | null;
  /** What visitors of the link get (see src/share/shareSettings.ts); null: the project's defaults apply. */
  shareSettings: unknown;
  /** Visitors of the link see the notes. */
  shareIncludeNotes: boolean;
  /** The link may be shown in an iframe on another site (`/embed/:token`). */
  shareAllowEmbed: boolean;
}

/** PUT /api/sessions/{id}/pin. */
export interface PinResponse {
  pinned: boolean;
  deleteAfterUtc: string | null;
}

/** A session's public link state. The token is stable while public and replaced by a reset. */
export interface SharingResponse {
  isPublic: boolean;
  shareToken: string | null;
  shareExpiresAtUtc: string | null;
  includeNotes: boolean;
  allowEmbed: boolean;
}

/** A share-settings object as the server stores it, or null for none. */
export interface ShareSettingsResponse {
  settings: unknown;
}

/** What an anonymous visitor gets for a share link: no ids of the owner's, and the settings already resolved (link, else project, else null). */
export interface SharedSessionResponse {
  session: SharedSessionDetail;
  projectName: string;
  sceneName: string;
  sceneVersion: number | null;
  settings: unknown;
  allowEmbed: boolean;
  /** Null when the owner keeps the notes to themselves. */
  notes: SharedNote[] | null;
}

/** A note as a visitor of a share link sees it: read only. */
export interface SharedNote {
  id: string;
  timeSec: number;
  text: string;
  createdAtUtc: string;
}

/** A note the owner left at a moment of a recording. */
export interface Note extends SharedNote {
  sessionId: string;
  updatedAtUtc: string;
}

/** GET /api/projects/{id}/onboarding: when each step of getting started first happened (null: not yet). */
export interface OnboardingResponse {
  clientConnected: boolean;
  clientConnectedAtUtc: string | null;
  connectionStringSet: boolean;
  connectionStringSetAtUtc: string | null;
  firstSceneUploaded: boolean;
  firstSceneUploadedAtUtc: string | null;
  firstSessionRecorded: boolean;
  firstSessionRecordedAtUtc: string | null;
}

/** A row of the project-wide recordings list. */
export interface ProjectSessionItem {
  id: string;
  sceneId: string;
  sceneName: string;
  sceneVersion: number | null;
  createdAtUtc: string;
  status: SessionStatus;
  endedCleanly: boolean;
  durationSeconds: number;
  replaySizeBytes: number;
  rawLogSizeBytes: number;
  infoLogCount: number;
  warningLogCount: number;
  errorLogCount: number;
  errorMessage: string | null;
  isPublic: boolean;
  pinned: boolean;
  deleteAfterUtc: string | null;
  noteCount: number;
  metadata: SessionMetadata;
}

export interface ProjectSessionsPage {
  items: ProjectSessionItem[];
  total: number;
  page: number;
  pageSize: number;
}

export type SkippedReason = 'recordingOrCompiling' | 'notFound';

/** POST /api/projects/{id}/sessions/delete: what was deleted and what was left alone, and why. */
export interface BulkDeleteResponse {
  deleted: string[];
  skipped: { id: string; reason: SkippedReason }[];
}

/** When a project emails its owner about replays. */
export type NotifyOnReplay = 'off' | 'failures' | 'all';

export interface NotificationSettings {
  notifyOnReplay: NotifyOnReplay;
}

/** Statuses that can still change on their own, so lists showing them keep refreshing. */
export const CHANGING_STATUSES: ReadonlySet<SessionStatus> = new Set(['Recording', 'Queued', 'Compiling', 'WaitingForScene']);

// ---- Admin (/api/admin) -----------------------------------------------------------------------

export interface AdminOverview {
  storage: { totalBytes: number; sceneBytes: number; rawLogBytes: number; replayBytes: number };
  disk: { totalBytes: number; freeBytes: number; minFreeBytes: number };
  accounts: { total: number; suspended: number; new7d: number; new30d: number; active7d: number; active30d: number };
  projects: number;
  scenes: number;
  uploads: number;
  sessions: number;
  recordingsLive: number;
  queue: QueueCounts;
  /** When the last backup finished; null if none is known. */
  lastBackupUtc: string | null;
  /** The last 30 days, oldest first. Storage is null for a day the daily snapshot did not run. */
  daily: AdminDay[];
}

export interface QueueCounts {
  queued: number;
  compiling: number;
  waitingForScene: number;
  failedSessions: number;
  scenesPending: number;
  scenesProcessing: number;
  scenesFailed: number;
}

export interface AdminDay {
  /** `yyyy-MM-dd`. */
  day: string;
  storageBytes: number | null;
  sceneBytes: number | null;
  rawLogBytes: number | null;
  replayBytes: number | null;
  signups: number;
  sessions: number;
  uploads: number;
}

export type AdminUserSort = 'email' | 'createdAt' | 'lastLogin' | 'projects' | 'scenes' | 'uploads' | 'sessions' | 'storage' | 'sessions24h';
export type SortDirection = 'asc' | 'desc';

export interface AdminUsersQuery {
  search: string;
  sort: AdminUserSort;
  dir: SortDirection;
  page: number;
  pageSize: number;
}

export interface AdminUserListItem {
  id: string;
  email: string;
  role: 'User' | 'Admin';
  createdAtUtc: string;
  lastLoginAtUtc: string | null;
  suspendedAtUtc: string | null;
  projects: number;
  scenes: number;
  uploads: number;
  sessions: number;
  storageBytes: number;
  /** The effective storage limit; 0 is unlimited. */
  storageLimitBytes: number;
  sessionsLast24h: number;
  hasLimitOverrides: boolean;
}

export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface InvitedUser {
  id: string;
  email: string;
  createdAtUtc: string;
}

/** The limits an account can have overridden. A value of 0 is unlimited. */
export interface LimitValues {
  storageBytes: number;
  maxProjects: number;
  maxConcurrentRecordings: number;
  maxSessionsPerDay: number;
  maxRecordedBytesPerDay: number;
  maxSessionMinutes: number;
  maxSessionBytes: number;
  maxSceneUploadBytes: number;
  maxRevisionsPerScene: number;
  /** Days a finished session is kept before it is deleted; 0 keeps them forever. */
  retentionDays: number;
}

export type LimitKey = keyof LimitValues;

/** The account's override (null: none, the default applies) beside the default and what is in force. */
export interface LimitEntry {
  default: number;
  override: number | null;
  effective: number;
}

export interface AuditEntry {
  id: string;
  atUtc: string;
  actorUserId: string | null;
  actorEmail: string | null;
  action: string;
  target: string | null;
  detail: string | null;
}

export interface AdminUserDetail {
  user: {
    id: string;
    email: string;
    role: 'User' | 'Admin';
    createdAtUtc: string;
    lastLoginAtUtc: string | null;
    suspendedAtUtc: string | null;
    suspendedReason: string | null;
  };
  usage: {
    projects: number;
    scenes: number;
    uploads: number;
    sessions: number;
    storageBytes: number;
    sceneBytes: number;
    rawLogBytes: number;
    replayBytes: number;
    recordingNow: number;
    sessionsLast24h: number;
    recordedBytesLast24h: number;
  };
  limits: Record<LimitKey, LimitEntry>;
  note: string | null;
  limitsUpdatedAtUtc: string | null;
  projects: {
    id: string;
    name: string;
    createdAtUtc: string;
    recordingPaused: boolean;
    scenes: number;
    uploads: number;
    sessions: number;
    storageBytes: number;
  }[];
  recentAudit: AuditEntry[];
}

/** PUT /api/admin/users/{id}/limits replaces the whole override set: a null or missing key clears it, 0 is unlimited. */
export type LimitsBody = { [K in LimitKey]: number | null } & { note: string | null };

export interface DeleteAccountResponse {
  versions: number;
  sessions: number;
  bytes: number;
}

export interface AdminSettings extends LimitValues {
  registrationOpen: boolean;
  minFreeDiskBytes: number;
  updatedAtUtc: string | null;
  updatedByEmail: string | null;
}

/** PUT /api/admin/settings: the admin's password, and the fields to change (omitted ones stay). */
export type AdminSettingsBody = { password: string } & Partial<Omit<AdminSettings, 'updatedAtUtc' | 'updatedByEmail'>>;

export interface FailedSessionJob {
  sessionId: string;
  projectId: string;
  projectName: string;
  ownerEmail: string;
  sceneId: string;
  createdAtUtc: string;
  rawLogSizeBytes: number;
  errorMessage: string | null;
}

export interface FailedSceneJob {
  projectId: string;
  projectName: string;
  ownerEmail: string;
  sceneId: string;
  hash: string;
  version: number;
  createdAtUtc: string;
  registryReady: boolean;
  errorMessage: string | null;
}

export interface AdminJobs {
  queue: QueueCounts;
  failedSessions: FailedSessionJob[];
  failedScenes: FailedSceneJob[];
}

/** Filters of the audit log. `actor` and `account` are account IDs (Guids). */
export interface AdminAuditQuery {
  actor: string;
  action: string;
  account: string;
  from: string;
  to: string;
  page: number;
  pageSize: number;
}

// ---- Account (/api/account) -------------------------------------------------------------------

export interface AccountUsage {
  projects: number;
  storageBytes: number;
  recordingSessions: number;
  sessionsToday: number;
  recordedBytesToday: number;
}

/** The account's effective limits. 0 is unlimited (for `retentionDays`: keep forever). */
export type AccountLimits = LimitValues;

export interface AccountResponse {
  email: string;
  isAdmin: boolean;
  createdAtUtc: string;
  termsAcceptedAtUtc: string | null;
  usage: AccountUsage;
  limits: AccountLimits;
}

export interface EmailChangeStarted {
  email: string;
  resendAfterSeconds: number;
}

export interface DeleteAccountResult {
  deletedVersions: number;
  deletedSessions: number;
  freedBytes: number;
}
