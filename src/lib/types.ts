export const VERSION_STATUSES = [
  "in_progress",
  "review_requested",
  "changes_requested",
  "approved",
  "rejected",
] as const;

export type VersionStatus = (typeof VERSION_STATUSES)[number];
export type UserRole = "superadmin" | "member";
/** Account plan for members. Superadmin is role-based, not a plan. Staff is membership via labelId. */
export type AccountPlan = "free" | "subscriber" | "label";
/** Per-project access in the review workspace. */
export type WorkspaceMode = "admin" | "composer" | "reviewer";
/** Superadmin shell: site Admin dashboard vs own Label app. */
export type SuperadminWorkspaceMode = "admin" | "label";
export type PlanLabel = "Superadmin" | "Subscriber" | "Label" | "Free member";

/** Enriched row for the superadmin users dashboard. */
export type AdminUserDto = {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  plan: AccountPlan;
  subscribed: boolean;
  planLabel: PlanLabel;
  avatarUrl: string | null;
  createdAt: number;
  ownedProjectCount: number;
  memberProjectCount: number;
  /** Labels only — how many staff belong to them. */
  staffCount: number;
  /** Labels only — org display name. */
  labelName: string | null;
  labelLogoUrl: string | null;
  /** Staff membership — which label they belong to (additive; any plan). */
  labelAccountId: string | null;
  labelAccountName: string | null;
  deletedAt?: number;
};

export type CommentDto = {
  id: string;
  versionId: string;
  parentId: string | null;
  authorUserId: string | null;
  authorName: string;
  body: string;
  timestampSeconds: number;
  resolved: boolean;
  createdAt: number;
  replies: CommentDto[];
};

export type VersionDto = {
  id: string;
  trackId: string;
  versionNumber: number;
  status: VersionStatus;
  originalFilename: string;
  mimeType: string;
  playbackReady: boolean;
  durationSeconds: number | null;
  unread: boolean;
  createdAt: number;
  comments: CommentDto[];
};

export type ReferenceDto = {
  id: string;
  trackId: string;
  title: string;
  url: string;
  createdAt: number;
};

export type ComposerDto = {
  id: string;
  name: string;
  email: string;
  avatarUrl: string | null;
};

/** People invited onto any project owned by a label / subscriber feed. */
export type InviteCirclePersonDto = ComposerDto & {
  plan: AccountPlan;
  planLabel: PlanLabel;
  projectCount: number;
  projectNames: string[];
};

export type DeliveryKind = "final" | "stem";

export type DeliveryDto = {
  id: string;
  trackId: string;
  kind: DeliveryKind;
  originalFilename: string;
  mimeType: string;
  createdAt: number;
};

export type TrackDto = {
  id: string;
  projectId: string;
  title: string;
  composerId: string | null;
  composerName: string;
  unread: boolean;
  /** Unread comment notification for the current viewer. */
  hasNewComment: boolean;
  createdAt: number;
  /** Delivery package locked — finals/stems committed. */
  committedAt: number | null;
  versions: VersionDto[];
  references: ReferenceDto[];
  deliveries: DeliveryDto[];
};

export type ProjectDto = {
  id: string;
  name: string;
  notes: string;
  ownerId: string;
  owner: ComposerDto;
  shareToken: string;
  inviteToken?: string;
  createdAt: number;
  tracks: TrackDto[];
  archivedTracks: TrackDto[];
  composers: ComposerDto[];
};

export type ProjectListItem = {
  id: string;
  name: string;
  createdAt: number;
  trackCount: number;
  unreadCount: number;
  ownership: "owned" | "shared" | "label";
  /** Who owns the project — set for shared/label access (label name, else subscriber name). */
  ownerName: string | null;
};

/** Approved track row for the owner Library (cross-project). */
export type LibraryTrackDto = {
  id: string;
  title: string;
  projectId: string;
  projectName: string;
  composerName: string;
  composerAvatarUrl: string | null;
  versionId: string;
  versionNumber: number;
  status: VersionStatus;
  durationSeconds: number | null;
  originalFilename: string;
  unread: boolean;
  committedAt: number | null;
  href: string;
};

export type NotificationType = "comment" | "version" | "track" | "status";

export type NotificationDto = {
  id: string;
  type: NotificationType;
  projectId: string;
  trackId: string | null;
  versionId: string | null;
  title: string;
  body: string;
  createdAt: number;
  readAt: number | null;
  href: string;
};
