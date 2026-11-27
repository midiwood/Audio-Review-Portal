import { and, desc, eq, inArray, isNotNull, isNull, ne, notInArray, or, sql } from "drizzle-orm";
import { nanoid } from "nanoid";
import { getDb } from "@/lib/db";
import { isPlaybackReady } from "@/lib/playback";
import {
  comments,
  notifications,
  projectMembers,
  projects,
  references,
  trackDeliveries,
  tracks,
  users,
  versions,
} from "@/lib/db/schema";
import type {
  AccountPlan,
  AdminUserDto,
  CommentDto,
  ComposerDto,
  DeliveryDto,
  DeliveryKind,
  NotificationDto,
  NotificationType,
  PlanLabel,
  ProjectDto,
  ProjectListItem,
  LibraryTrackDto,
  ReferenceDto,
  TrackDto,
  UserRole,
  VersionDto,
  VersionStatus,
} from "@/lib/types";

export type AccessKind = "admin" | "composer";

export type ProjectAccess = {
  kind: AccessKind;
  project: typeof projects.$inferSelect;
};

export function findUserByEmail(email: string) {
  const user = getDb().select().from(users).where(eq(users.email, email.trim().toLowerCase())).get();
  if (!user || user.deletedAt != null) return undefined;
  return user;
}

/** Includes soft-deleted rows — for unique-email checks on signup. */
export function emailTaken(email: string) {
  return Boolean(getDb().select({ id: users.id }).from(users).where(eq(users.email, email.trim().toLowerCase())).get());
}

export function findUserById(id: string) {
  const user = getDb().select().from(users).where(eq(users.id, id)).get();
  if (!user || user.deletedAt != null) return undefined;
  return user;
}

function avatarUrlFor(user: { id: string; avatarFilename: string | null }) {
  return user.avatarFilename ? `/api/avatars/${user.id}?v=${encodeURIComponent(user.avatarFilename)}` : null;
}

function labelLogoUrlFor(user: { id: string; labelLogoFilename: string | null }) {
  return user.labelLogoFilename
    ? `/api/label-logos/${user.id}?v=${encodeURIComponent(user.labelLogoFilename)}`
    : null;
}

/** Display name for a label org — falls back to personal name only if unset. */
export function labelDisplayName(user: {
  labelName: string | null;
  name: string;
  email: string;
}) {
  const label = user.labelName?.trim();
  if (label) return label;
  return user.name || user.email.split("@")[0] || "Label";
}

/** Label plan, or a superadmin acting as the owner of their own label. */
export function accountHasLabelPrivileges(user: {
  role: string | null | undefined;
  plan: string | null | undefined;
  subscribed?: number | boolean | null;
}) {
  return normalizeUserRole(user.role) === "superadmin" || normalizeAccountPlan(user.plan, user.subscribed) === "label";
}

export function normalizeUserRole(role: string | null | undefined): UserRole {
  if (role === "superadmin" || role === "admin") return "superadmin";
  return "member";
}

export function normalizeAccountPlan(
  plan: string | null | undefined,
  subscribed?: number | boolean | null,
): AccountPlan {
  // Legacy: staff was a plan; treat as free (membership lives on labelId).
  if (plan === "staff") return "free";
  if (plan === "subscriber" || plan === "label" || plan === "free") return plan;
  return subscribed ? "subscriber" : "free";
}

function planToSubscribedFlag(plan: AccountPlan) {
  return plan === "free" ? 0 : 1;
}

function planLabelFor(role: UserRole, plan: AccountPlan): PlanLabel {
  if (role === "superadmin") return "Superadmin";
  if (plan === "label") return "Label";
  if (plan === "subscriber") return "Subscriber";
  return "Free member";
}

export function createUser(input: {
  email: string;
  name: string;
  passwordHash: string;
  role?: UserRole;
  subscribed?: boolean;
  plan?: AccountPlan;
  labelId?: string | null;
  avatarFilename?: string | null;
}) {
  const id = nanoid();
  const role = input.role ?? "member";
  const plan: AccountPlan =
    role === "superadmin"
      ? "subscriber"
      : input.plan ?? (input.subscribed ? "subscriber" : "free");
  getDb()
    .insert(users)
    .values({
      id,
      email: input.email.trim().toLowerCase(),
      name: input.name.trim(),
      passwordHash: input.passwordHash,
      role,
      plan,
      subscribed: role === "superadmin" ? 1 : planToSubscribedFlag(plan),
      labelId: input.labelId ?? null,
      staffInviteToken: plan === "label" || role === "superadmin" ? nanoid(21) : null,
      avatarFilename: input.avatarFilename ?? null,
      createdAt: Date.now(),
    })
    .run();
  return findUserById(id)!;
}

export function updateUser(
  id: string,
  patch: {
    name?: string;
    email?: string;
    passwordHash?: string;
    avatarFilename?: string | null;
    subscribed?: boolean;
    plan?: AccountPlan;
    labelId?: string | null;
    staffInviteToken?: string | null;
    labelName?: string | null;
    labelLogoFilename?: string | null;
  },
) {
  const updates: Partial<typeof users.$inferInsert> = {};
  if (patch.name !== undefined) updates.name = patch.name.trim();
  if (patch.email !== undefined) updates.email = patch.email.trim().toLowerCase();
  if (patch.passwordHash !== undefined) updates.passwordHash = patch.passwordHash;
  if (patch.avatarFilename !== undefined) updates.avatarFilename = patch.avatarFilename;
  if (patch.plan !== undefined) {
    updates.plan = patch.plan;
    updates.subscribed = planToSubscribedFlag(patch.plan);
  } else if (patch.subscribed !== undefined) {
    updates.subscribed = patch.subscribed ? 1 : 0;
    updates.plan = patch.subscribed ? "subscriber" : "free";
  }
  if (patch.labelId !== undefined) updates.labelId = patch.labelId;
  if (patch.staffInviteToken !== undefined) updates.staffInviteToken = patch.staffInviteToken;
  if (patch.labelName !== undefined) updates.labelName = patch.labelName;
  if (patch.labelLogoFilename !== undefined) updates.labelLogoFilename = patch.labelLogoFilename;
  if (Object.keys(updates).length) {
    getDb().update(users).set(updates).where(eq(users.id, id)).run();
  }
  return findUserById(id)!;
}

export function toProfileDto(user: typeof users.$inferSelect) {
  const role = normalizeUserRole(user.role);
  const plan = role === "superadmin" ? ("subscriber" as const) : normalizeAccountPlan(user.plan, user.subscribed);
  const subscribed = plan !== "free" || role === "superadmin";
  const isLabel = accountHasLabelPrivileges(user);
  return {
    id: user.id,
    name: user.name || user.email.split("@")[0],
    email: user.email,
    role,
    plan,
    labelId: user.labelId ?? null,
    subscribed,
    planLabel: planLabelFor(role, plan),
    avatarUrl: avatarUrlFor(user),
    staffInviteToken: isLabel ? user.staffInviteToken ?? null : null,
    labelName: isLabel ? user.labelName?.trim() || null : null,
    labelLogoUrl: isLabel ? labelLogoUrlFor(user) : null,
  };
}

export function listProjectMemberIds(projectId: string): Set<string> {
  const rows = getDb()
    .select({ userId: projectMembers.userId })
    .from(projectMembers)
    .where(eq(projectMembers.projectId, projectId))
    .all();
  return new Set(rows.map((row) => row.userId));
}

/** Studio-owned tracks, plus tracks whose composer is currently on the project. */
export function isTrackSharedWithStudio(
  track: { composerId: string | null },
  project: { id: string; ownerId: string },
  memberIds = listProjectMemberIds(project.id),
) {
  if (!track.composerId || track.composerId === project.ownerId) return true;
  return memberIds.has(track.composerId);
}

/** True when userId is staff of the given label account. */
export function userIsStaffOfLabel(userId: string, labelId: string) {
  const user = findUserById(userId);
  if (!user) return false;
  return user.labelId === labelId;
}

export function userIsSuperadmin(userId: string) {
  const user = findUserById(userId);
  return Boolean(user && normalizeUserRole(user.role) === "superadmin");
}

/** Site-wide project access — only when caller passes globalAdmin (superadmin Admin mode). */
export type DataAccessContext = {
  globalAdmin?: boolean;
};

export function getProjectAccess(
  projectId: string,
  userId: string,
  ctx?: DataAccessContext,
): ProjectAccess | null {
  const db = getDb();
  const project = db.select().from(projects).where(eq(projects.id, projectId)).get();
  if (!project || project.deletedAt != null) return null;
  if (ctx?.globalAdmin) return { kind: "admin", project };
  if (project.ownerId === userId) return { kind: "admin", project };
  if (userIsStaffOfLabel(userId, project.ownerId)) return { kind: "admin", project };
  const member = db
    .select()
    .from(projectMembers)
    .where(and(eq(projectMembers.projectId, projectId), eq(projectMembers.userId, userId)))
    .get();
  if (member) return { kind: "composer", project };
  return null;
}

export function getProjectByInviteToken(token: string) {
  const project = getDb().select().from(projects).where(eq(projects.inviteToken, token)).get() ?? null;
  if (!project || project.deletedAt != null) return null;
  return project;
}

export function addProjectMember(projectId: string, userId: string) {
  const db = getDb();
  const existing = db
    .select()
    .from(projectMembers)
    .where(and(eq(projectMembers.projectId, projectId), eq(projectMembers.userId, userId)))
    .get();
  if (existing) return existing;
  const id = nanoid();
  db.insert(projectMembers)
    .values({ id, projectId, userId, createdAt: Date.now() })
    .run();
  return db.select().from(projectMembers).where(eq(projectMembers.id, id)).get()!;
}

export function removeProjectMember(projectId: string, userId: string) {
  getDb()
    .delete(projectMembers)
    .where(and(eq(projectMembers.projectId, projectId), eq(projectMembers.userId, userId)))
    .run();
}

export function listComposers(projectId: string): ComposerDto[] {
  const db = getDb();
  const rows = db
    .select({ user: users })
    .from(projectMembers)
    .innerJoin(users, eq(users.id, projectMembers.userId))
    .where(eq(projectMembers.projectId, projectId))
    .orderBy(projectMembers.createdAt)
    .all();
  return rows.map((row) => ({
    id: row.user.id,
    name: row.user.name || row.user.email.split("@")[0],
    email: row.user.email,
    avatarUrl: avatarUrlFor(row.user),
  }));
}

function toComposerDto(user: typeof users.$inferSelect): ComposerDto {
  if (accountHasLabelPrivileges(user)) {
    return {
      id: user.id,
      name: labelDisplayName(user),
      email: user.email,
      avatarUrl: labelLogoUrlFor(user) ?? avatarUrlFor(user),
    };
  }
  return {
    id: user.id,
    name: user.name || user.email.split("@")[0],
    email: user.email,
    avatarUrl: avatarUrlFor(user),
  };
}

export function updateLabelBranding(
  labelId: string,
  patch: { labelName?: string; labelLogoFilename?: string | null },
) {
  const user = findUserById(labelId);
  if (!user || !accountHasLabelPrivileges(user)) return null;
  const updates: { labelName?: string | null; labelLogoFilename?: string | null } = {};
  if (patch.labelName !== undefined) {
    const next = patch.labelName.trim();
    updates.labelName = next || null;
  }
  if (patch.labelLogoFilename !== undefined) {
    updates.labelLogoFilename = patch.labelLogoFilename;
  }
  return toProfileDto(updateUser(labelId, updates));
}

export type InviteCirclePerson = ComposerDto & {
  plan: AccountPlan;
  planLabel: PlanLabel;
  projectCount: number;
  projectNames: string[];
};

/**
 * Everyone invited onto any project owned by this account (label / subscriber feed).
 * Includes memberships on trashed projects so the circle is not lost.
 */
export function listInviteCircleForOwner(ownerId: string): InviteCirclePerson[] {
  const db = getDb();
  const rows = db
    .select({
      user: users,
      projectId: projects.id,
      projectName: projects.name,
      projectDeletedAt: projects.deletedAt,
    })
    .from(projectMembers)
    .innerJoin(projects, eq(projects.id, projectMembers.projectId))
    .innerJoin(users, eq(users.id, projectMembers.userId))
    .where(
      and(
        eq(projects.ownerId, ownerId),
        ne(users.id, ownerId),
        isNull(users.deletedAt),
      ),
    )
    .orderBy(users.name, users.email, projects.name)
    .all();

  const byId = new Map<
    string,
    {
      user: (typeof users.$inferSelect);
      projects: Map<string, { name: string; active: boolean }>;
    }
  >();

  for (const row of rows) {
    let entry = byId.get(row.user.id);
    if (!entry) {
      entry = { user: row.user, projects: new Map() };
      byId.set(row.user.id, entry);
    }
    if (!entry.projects.has(row.projectId)) {
      entry.projects.set(row.projectId, {
        name: row.projectName,
        active: row.projectDeletedAt == null,
      });
    }
  }

  return [...byId.values()]
    .map(({ user, projects: projectMap }) => {
      const plan = normalizeAccountPlan(user.plan, user.subscribed);
      const activeNames = [...projectMap.values()]
        .filter((p) => p.active)
        .map((p) => p.name)
        .sort((a, b) => a.localeCompare(b));
      const trashedNames = [...projectMap.values()]
        .filter((p) => !p.active)
        .map((p) => p.name)
        .sort((a, b) => a.localeCompare(b));
      return {
        ...toComposerDto(user),
        plan,
        planLabel: planLabelFor(normalizeUserRole(user.role), plan),
        projectCount: projectMap.size,
        projectNames: [...activeNames, ...trashedNames.map((n) => `${n} (trashed)`)],
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
}

/**
 * People this studio can re-add: anyone previously invited onto the owner's
 * projects (the invite circle), minus anyone already on this project.
 * First-time invites stay invite-link only — no global member directory.
 */
export function listInviteableComposers(projectId: string): ComposerDto[] {
  const db = getDb();
  const project = db.select().from(projects).where(eq(projects.id, projectId)).get();
  if (!project) return [];
  const members = new Set(
    db
      .select({ userId: projectMembers.userId })
      .from(projectMembers)
      .where(eq(projectMembers.projectId, projectId))
      .all()
      .map((row) => row.userId),
  );
  members.add(project.ownerId);

  return listInviteCircleForOwner(project.ownerId)
    .filter((person) => !members.has(person.id) && findComposerById(person.id))
    .map(({ id, name, email, avatarUrl }) => ({ id, name, email, avatarUrl }));
}

export function findComposerById(userId: string) {
  const user = findUserById(userId);
  if (!user || normalizeUserRole(user.role) !== "member") return null;
  return user;
}

function mapComment(row: typeof comments.$inferSelect): CommentDto {
  return {
    id: row.id,
    versionId: row.versionId,
    parentId: row.parentId ?? null,
    authorUserId: row.authorUserId ?? null,
    authorName: row.authorName,
    body: row.body,
    timestampSeconds: row.timestampSeconds,
    resolved: Boolean(row.resolved),
    createdAt: row.createdAt,
    replies: [],
  };
}

export function isCommentAuthor(
  comment: { authorUserId: string | null; authorName: string },
  identity: { userId?: string | null; authorName?: string | null },
) {
  if (comment.authorUserId) {
    return Boolean(identity.userId && comment.authorUserId === identity.userId);
  }
  const name = identity.authorName?.trim().toLowerCase();
  return Boolean(name && name === comment.authorName.trim().toLowerCase());
}

function nestComments(rows: CommentDto[]): CommentDto[] {
  const byId = new Map(rows.map((comment) => [comment.id, { ...comment, replies: [] as CommentDto[] }]));
  const roots: CommentDto[] = [];
  for (const comment of byId.values()) {
    if (comment.parentId && byId.has(comment.parentId)) {
      byId.get(comment.parentId)!.replies.push(comment);
    } else {
      roots.push(comment);
    }
  }
  for (const comment of byId.values()) {
    comment.replies.sort((a, b) => a.createdAt - b.createdAt);
  }
  roots.sort((a, b) => a.timestampSeconds - b.timestampSeconds || a.createdAt - b.createdAt);
  return roots;
}

function assembleProject(
  project: typeof projects.$inferSelect,
  trackRows: (typeof tracks.$inferSelect)[],
  versionRows: (typeof versions.$inferSelect)[],
  commentRows: (typeof comments.$inferSelect)[],
  referenceRows: (typeof references.$inferSelect)[],
  deliveryRows: (typeof trackDeliveries.$inferSelect)[],
  userRows: (typeof users.$inferSelect)[],
  options: { includeComments: boolean; includeInvite: boolean; includeComposers: boolean },
): ProjectDto {
  const usersById = new Map(userRows.map((user) => [user.id, user]));
  const commentsByVersion = new Map<string, CommentDto[]>();
  if (options.includeComments) {
    for (const comment of commentRows) {
      const list = commentsByVersion.get(comment.versionId) ?? [];
      list.push(mapComment(comment));
      commentsByVersion.set(comment.versionId, list);
    }
    for (const [versionId, list] of commentsByVersion) {
      commentsByVersion.set(versionId, nestComments(list));
    }
  }

  const versionsByTrack = new Map<string, VersionDto[]>();
  for (const version of versionRows) {
    const list = versionsByTrack.get(version.trackId) ?? [];
    list.push({
      id: version.id,
      trackId: version.trackId,
      versionNumber: version.versionNumber,
      status: version.status as VersionStatus,
      originalFilename: version.originalFilename,
      mimeType: version.mimeType,
      playbackReady: isPlaybackReady(version.storedFilename, version.originalFilename, version.mimeType),
      durationSeconds: version.durationSeconds,
      unread: Boolean(version.unreadForAdmin),
      createdAt: version.createdAt,
      comments: commentsByVersion.get(version.id) ?? [],
    });
    versionsByTrack.set(version.trackId, list);
  }
  for (const list of versionsByTrack.values()) {
    list.sort((a, b) => a.versionNumber - b.versionNumber);
  }

  const referencesByTrack = new Map<string, ReferenceDto[]>();
  for (const ref of referenceRows) {
    const list = referencesByTrack.get(ref.trackId) ?? [];
    list.push({
      id: ref.id,
      trackId: ref.trackId,
      title: ref.title,
      url: ref.url,
      createdAt: ref.createdAt,
    });
    referencesByTrack.set(ref.trackId, list);
  }

  const deliveriesByTrack = new Map<string, DeliveryDto[]>();
  for (const row of deliveryRows) {
    const list = deliveriesByTrack.get(row.trackId) ?? [];
    list.push({
      id: row.id,
      trackId: row.trackId,
      kind: row.kind === "final" ? "final" : "stem",
      originalFilename: row.originalFilename,
      mimeType: row.mimeType,
      createdAt: row.createdAt,
    });
    deliveriesByTrack.set(row.trackId, list);
  }

  const trackDtos: TrackDto[] = trackRows
    .slice()
    .sort((a, b) => a.createdAt - b.createdAt)
    .map((track) => {
      const composer = track.composerId ? usersById.get(track.composerId) : undefined;
      const trackVersions = versionsByTrack.get(track.id) ?? [];
      const composerDto = composer ? toComposerDto(composer) : null;
      return {
        id: track.id,
        projectId: track.projectId,
        title: track.title,
        composerId: track.composerId,
        composerName: composerDto?.name || "Studio",
        unread: trackVersions.some((version) => version.unread),
        hasNewComment: false,
        createdAt: track.createdAt,
        committedAt: track.committedAt ?? null,
        versions: trackVersions,
        references: (referencesByTrack.get(track.id) ?? []).sort((a, b) => a.createdAt - b.createdAt),
        deliveries: (deliveriesByTrack.get(track.id) ?? []).sort((a, b) => a.createdAt - b.createdAt),
      };
    });

  const ownerRow =
    usersById.get(project.ownerId) ??
    getDb().select().from(users).where(eq(users.id, project.ownerId)).get();
  const owner: ComposerDto = ownerRow
    ? toComposerDto(ownerRow)
    : { id: project.ownerId, name: "Studio", email: "", avatarUrl: null };

  return {
    id: project.id,
    name: project.name,
    notes: project.notes,
    ownerId: project.ownerId,
    owner,
    shareToken: project.shareToken,
    inviteToken: options.includeInvite ? project.inviteToken : undefined,
    createdAt: project.createdAt,
    tracks: trackDtos,
    archivedTracks: [],
    composers: options.includeComposers ? listComposers(project.id) : [],
  };
}

function filterProjectTracks(
  trackRows: (typeof tracks.$inferSelect)[],
  project: typeof projects.$inferSelect,
  composerId?: string,
) {
  if (composerId) {
    return trackRows.filter((track) => track.composerId === composerId);
  }
  const memberIds = listProjectMemberIds(project.id);
  return trackRows.filter((track) => isTrackSharedWithStudio(track, project, memberIds));
}

function loadProjectTrackRows(
  project: typeof projects.$inferSelect,
  options: { composerId?: string; archived: boolean },
) {
  const db = getDb();
  const deletedFilter = options.archived ? isNotNull(tracks.deletedAt) : isNull(tracks.deletedAt);
  const trackRows = db
    .select()
    .from(tracks)
    .where(and(eq(tracks.projectId, project.id), deletedFilter))
    .all();
  return filterProjectTracks(trackRows, project, options.composerId);
}

function loadTrackBundle(
  trackRows: (typeof tracks.$inferSelect)[],
  includeComments: boolean,
) {
  const db = getDb();
  const trackIds = trackRows.map((t) => t.id);
  const versionRows =
    trackIds.length === 0
      ? []
      : db.select().from(versions).where(inArray(versions.trackId, trackIds)).all();
  const versionIds = versionRows.map((v) => v.id);
  const commentRows =
    !includeComments || versionIds.length === 0
      ? []
      : db.select().from(comments).where(inArray(comments.versionId, versionIds)).all();
  const referenceRows =
    trackIds.length === 0
      ? []
      : db.select().from(references).where(inArray(references.trackId, trackIds)).all();
  const deliveryRows =
    trackIds.length === 0
      ? []
      : db.select().from(trackDeliveries).where(inArray(trackDeliveries.trackId, trackIds)).all();
  const composerIds = [...new Set(trackRows.map((t) => t.composerId).filter(Boolean))] as string[];
  const userRows =
    composerIds.length === 0 ? [] : db.select().from(users).where(inArray(users.id, composerIds)).all();
  return { trackRows, versionRows, commentRows, referenceRows, deliveryRows, userRows };
}

function loadProjectDetail(
  project: typeof projects.$inferSelect,
  options: {
    composerId?: string;
    includeComments: boolean;
    includeInvite: boolean;
    includeComposers?: boolean;
    includeArchived?: boolean;
  },
): ProjectDto {
  const activeRows = loadProjectTrackRows(project, { composerId: options.composerId, archived: false });
  const activeBundle = loadTrackBundle(activeRows, options.includeComments);
  const projectDto = assembleProject(
    project,
    activeBundle.trackRows,
    activeBundle.versionRows,
    activeBundle.commentRows,
    activeBundle.referenceRows,
    activeBundle.deliveryRows,
    activeBundle.userRows,
    {
      includeComments: options.includeComments,
      includeInvite: options.includeInvite,
      includeComposers: Boolean(options.includeComposers),
    },
  );

  if (!options.includeArchived) return projectDto;

  const archivedRows = loadProjectTrackRows(project, { composerId: options.composerId, archived: true });
  const archivedBundle = loadTrackBundle(archivedRows, false);
  const archivedDto = assembleProject(
    project,
    archivedBundle.trackRows,
    archivedBundle.versionRows,
    archivedBundle.commentRows,
    archivedBundle.referenceRows,
    archivedBundle.deliveryRows,
    archivedBundle.userRows,
    {
      includeComments: false,
      includeInvite: false,
      includeComposers: false,
    },
  );
  return { ...projectDto, archivedTracks: archivedDto.tracks };
}

const studioVisibleTrack = sql`(
  ${tracks.composerId} is null
  or ${tracks.composerId} = ${projects.ownerId}
  or exists (
    select 1 from ${projectMembers}
    where ${projectMembers.projectId} = ${projects.id}
      and ${projectMembers.userId} = ${tracks.composerId}
  )
)`;

export function listProjectsForUser(userId: string, ctx?: DataAccessContext): ProjectListItem[] {
  const db = getDb();
  const me = findUserById(userId);
  const staffLabelId = me?.labelId ?? null;
  const asSuperadmin = Boolean(ctx?.globalAdmin);

  const projectListSelect = {
    id: projects.id,
    name: projects.name,
    createdAt: projects.createdAt,
    trackCount: sql<number>`count(distinct case when ${tracks.id} is not null and ${tracks.deletedAt} is null and ${studioVisibleTrack} then ${tracks.id} end)`.as(
      "track_count",
    ),
    unreadCount: sql<number>`count(distinct case when ${versions.unreadForAdmin} = 1 and ${tracks.deletedAt} is null and ${studioVisibleTrack} then ${tracks.id} end)`.as(
      "unread_count",
    ),
  };

  if (asSuperadmin) {
    return db
      .select(projectListSelect)
      .from(projects)
      .leftJoin(tracks, eq(tracks.projectId, projects.id))
      .leftJoin(versions, eq(versions.trackId, tracks.id))
      .where(isNull(projects.deletedAt))
      .groupBy(projects.id)
      .orderBy(desc(projects.createdAt))
      .all()
      .map((row) => ({
        id: row.id,
        name: row.name,
        createdAt: row.createdAt,
        trackCount: Number(row.trackCount),
        unreadCount: Number(row.unreadCount),
        ownership: "owned" as const,
        ownerName: null,
      }));
  }

  const owned = db
    .select(projectListSelect)
    .from(projects)
    .leftJoin(tracks, eq(tracks.projectId, projects.id))
    .leftJoin(versions, eq(versions.trackId, tracks.id))
    .where(and(eq(projects.ownerId, userId), isNull(projects.deletedAt)))
    .groupBy(projects.id)
    .orderBy(desc(projects.createdAt))
    .all()
    .map((row) => ({
      id: row.id,
      name: row.name,
      createdAt: row.createdAt,
      trackCount: Number(row.trackCount),
      unreadCount: Number(row.unreadCount),
      ownership: "owned" as const,
      ownerName: null,
    }));

  const staffLabel = staffLabelId ? findUserById(staffLabelId) : null;
  const staffLabelName = staffLabel ? labelDisplayName(staffLabel) : null;

  const labelFeed =
    staffLabelId == null
      ? []
      : db
          .select({
            id: projects.id,
            name: projects.name,
            createdAt: projects.createdAt,
            trackCount: sql<number>`count(distinct case when ${tracks.id} is not null and ${tracks.deletedAt} is null and ${studioVisibleTrack} then ${tracks.id} end)`.as(
              "track_count",
            ),
            unreadCount: sql<number>`count(distinct case when ${versions.unreadForAdmin} = 1 and ${tracks.deletedAt} is null and ${studioVisibleTrack} then ${tracks.id} end)`.as(
              "unread_count",
            ),
          })
          .from(projects)
          .leftJoin(tracks, eq(tracks.projectId, projects.id))
          .leftJoin(versions, eq(versions.trackId, tracks.id))
          .where(and(eq(projects.ownerId, staffLabelId), isNull(projects.deletedAt)))
          .groupBy(projects.id)
          .orderBy(desc(projects.createdAt))
          .all()
          .map((row) => ({
            id: row.id,
            name: row.name,
            createdAt: row.createdAt,
            trackCount: Number(row.trackCount),
            unreadCount: Number(row.unreadCount),
            ownership: "label" as const,
            ownerName: staffLabelName,
          }));

  const ownedIds = new Set(owned.map((p) => p.id));
  const labelIds = new Set(labelFeed.map((p) => p.id));

  const shared = db
    .select({
      id: projects.id,
      name: projects.name,
      createdAt: projects.createdAt,
      ownerId: projects.ownerId,
      trackCount: sql<number>`count(distinct case when ${tracks.composerId} = ${userId} and ${tracks.deletedAt} is null then ${tracks.id} end)`.as(
        "track_count",
      ),
    })
    .from(projects)
    .innerJoin(
      projectMembers,
      and(eq(projectMembers.projectId, projects.id), eq(projectMembers.userId, userId)),
    )
    .leftJoin(
      tracks,
      and(eq(tracks.projectId, projects.id), eq(tracks.composerId, userId), isNull(tracks.deletedAt)),
    )
    .where(and(isNull(projects.deletedAt), ne(projects.ownerId, userId)))
    .groupBy(projects.id)
    .orderBy(desc(projects.createdAt))
    .all()
    .filter((row) => !ownedIds.has(row.id) && !labelIds.has(row.id))
    .map((row) => {
      const owner = findUserById(row.ownerId);
      const ownerName = owner
        ? accountHasLabelPrivileges(owner)
          ? labelDisplayName(owner)
          : owner.name?.trim() || owner.email.split("@")[0] || "Studio"
        : "Studio";
      return {
        id: row.id,
        name: row.name,
        createdAt: row.createdAt,
        trackCount: Number(row.trackCount),
        unreadCount: 0,
        ownership: "shared" as const,
        ownerName,
      };
    });

  return [...owned, ...labelFeed, ...shared].sort((a, b) => b.createdAt - a.createdAt);
}

/**
 * Approved tracks across projects the viewer owns (label / subscriber / staff feed).
 * Used by the owner Library — not shared composer uploads on other studios.
 */
export function listTracksForUser(userId: string, ctx?: DataAccessContext): LibraryTrackDto[] {
  const db = getDb();
  const me = findUserById(userId);
  const asSuperadmin = Boolean(ctx?.globalAdmin);
  const feedOwnerIds = me?.labelId ? [userId, me.labelId] : [userId];

  const trackRows = db
    .select({
      trackId: tracks.id,
      title: tracks.title,
      composerId: tracks.composerId,
      projectId: projects.id,
      projectName: projects.name,
      projectOwnerId: projects.ownerId,
      trackCreatedAt: tracks.createdAt,
      committedAt: tracks.committedAt,
      composerName: users.name,
      composerEmail: users.email,
      composerAvatarFilename: users.avatarFilename,
    })
    .from(tracks)
    .innerJoin(projects, eq(tracks.projectId, projects.id))
    .leftJoin(users, eq(tracks.composerId, users.id))
    .where(
      and(
        asSuperadmin ? sql`1=1` : inArray(projects.ownerId, feedOwnerIds),
        isNull(projects.deletedAt),
        isNull(tracks.deletedAt),
        studioVisibleTrack,
      ),
    )
    .all();

  if (trackRows.length === 0) return [];

  const trackIds = trackRows.map((row) => row.trackId);
  const approvedVersions = db
    .select()
    .from(versions)
    .where(and(inArray(versions.trackId, trackIds), eq(versions.status, "approved")))
    .all();

  const approvedByTrack = new Map<string, (typeof approvedVersions)[number]>();
  for (const version of approvedVersions) {
    const existing = approvedByTrack.get(version.trackId);
    if (!existing || version.versionNumber > existing.versionNumber) {
      approvedByTrack.set(version.trackId, version);
    }
  }

  const ownerIds = [...new Set(trackRows.map((row) => row.projectOwnerId))];
  const owners = db.select().from(users).where(inArray(users.id, ownerIds)).all();
  const ownersById = new Map(owners.map((user) => [user.id, user]));

  const result: LibraryTrackDto[] = [];
  for (const row of trackRows) {
    const preferred = approvedByTrack.get(row.trackId);
    if (!preferred) continue;

    const isStudioTrack = !row.composerId || row.composerId === row.projectOwnerId;
    const owner = ownersById.get(row.projectOwnerId);
    const ownerIsLabel = owner ? accountHasLabelPrivileges(owner) : false;
    const composerName = isStudioTrack
      ? owner
        ? ownerIsLabel
          ? labelDisplayName(owner)
          : owner.name || owner.email.split("@")[0] || "Studio"
        : "Studio"
      : row.composerName || row.composerEmail?.split("@")[0] || "Composer";
    const composerAvatarUrl = isStudioTrack
      ? owner
        ? ownerIsLabel
          ? labelLogoUrlFor(owner) ?? avatarUrlFor(owner)
          : avatarUrlFor(owner)
        : null
      : row.composerId
        ? avatarUrlFor({ id: row.composerId, avatarFilename: row.composerAvatarFilename })
        : null;

    result.push({
      id: row.trackId,
      title: row.title,
      projectId: row.projectId,
      projectName: row.projectName,
      composerName,
      composerAvatarUrl,
      versionId: preferred.id,
      versionNumber: preferred.versionNumber,
      status: preferred.status as VersionStatus,
      durationSeconds: preferred.durationSeconds,
      originalFilename: preferred.originalFilename,
      unread: Boolean(preferred.unreadForAdmin),
      committedAt: row.committedAt ?? null,
      href: notificationHref(row.projectId, row.trackId),
    });
  }

  return result.sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: "base" }));
}

export function listUsersForAdmin() {
  return listUsersDashboardForAdmin().filter((u) => !u.deletedAt);
}

export function listDeletedUsersForAdmin() {
  return listUsersDashboardForAdmin().filter((u): u is AdminUserDto & { deletedAt: number } => u.deletedAt != null);
}

/** Full user directory for the superadmin dashboard (active + deleted). */
export function listUsersDashboardForAdmin(): AdminUserDto[] {
  const db = getDb();
  const allUsers = db.select().from(users).orderBy(desc(users.createdAt)).all();

  const ownedCounts = db
    .select({
      ownerId: projects.ownerId,
      count: sql<number>`count(*)`.as("count"),
    })
    .from(projects)
    .where(isNull(projects.deletedAt))
    .groupBy(projects.ownerId)
    .all();
  const ownedByUser = new Map(ownedCounts.map((row) => [row.ownerId, Number(row.count)]));

  const memberCounts = db
    .select({
      userId: projectMembers.userId,
      count: sql<number>`count(*)`.as("count"),
    })
    .from(projectMembers)
    .innerJoin(projects, eq(projects.id, projectMembers.projectId))
    .where(isNull(projects.deletedAt))
    .groupBy(projectMembers.userId)
    .all();
  const memberByUser = new Map(memberCounts.map((row) => [row.userId, Number(row.count)]));

  const staffCounts = db
    .select({
      labelId: users.labelId,
      count: sql<number>`count(*)`.as("count"),
    })
    .from(users)
    .where(and(isNull(users.deletedAt), isNotNull(users.labelId)))
    .groupBy(users.labelId)
    .all();
  const staffByLabel = new Map(
    staffCounts.filter((row) => row.labelId).map((row) => [row.labelId as string, Number(row.count)]),
  );

  const labelsById = new Map(
    allUsers.filter((u) => accountHasLabelPrivileges(u)).map((u) => [u.id, u]),
  );

  return allUsers.map((user) => {
    const profile = toProfileDto(user);
    const plan = profile.plan;
    const labelAccount = user.labelId ? labelsById.get(user.labelId) : undefined;
    return {
      id: profile.id,
      name: profile.name,
      email: profile.email,
      role: profile.role,
      plan,
      subscribed: profile.subscribed,
      planLabel: profile.planLabel,
      avatarUrl: profile.avatarUrl,
      createdAt: user.createdAt,
      ownedProjectCount: ownedByUser.get(user.id) ?? 0,
      memberProjectCount: memberByUser.get(user.id) ?? 0,
      staffCount:
        plan === "label" || profile.role === "superadmin" ? staffByLabel.get(user.id) ?? 0 : 0,
      labelName: plan === "label" || profile.role === "superadmin" ? profile.labelName : null,
      labelLogoUrl: plan === "label" || profile.role === "superadmin" ? profile.labelLogoUrl : null,
      labelAccountId: user.labelId ?? null,
      labelAccountName: labelAccount ? labelDisplayName(labelAccount) : null,
      deletedAt: user.deletedAt ?? undefined,
    };
  });
}

export function setUserSubscribed(userId: string, subscribed: boolean) {
  return setUserPlan(userId, subscribed ? "subscriber" : "free");
}

/** Superadmin assigns Free / Subscriber / Label. Staff membership is via label invite / Staff page. */
export function setUserPlan(userId: string, plan: "free" | "subscriber" | "label") {
  const user = findUserById(userId);
  if (!user) return null;
  if (normalizeUserRole(user.role) === "superadmin") {
    return toProfileDto(user);
  }

  const previous = normalizeAccountPlan(user.plan, user.subscribed);
  if (previous === "label" && plan !== "label") {
    clearStaffForLabel(userId);
  }

  // Do not clear labelId — staff membership is additive across plan changes.
  const patch: Parameters<typeof updateUser>[1] = { plan };
  if (plan === "label") {
    patch.staffInviteToken = user.staffInviteToken || nanoid(21);
  } else if (previous === "label") {
    patch.staffInviteToken = null;
  }
  return toProfileDto(updateUser(userId, patch));
}

function clearStaffForLabel(labelId: string) {
  getDb()
    .update(users)
    .set({ labelId: null })
    .where(and(eq(users.labelId, labelId), isNull(users.deletedAt)))
    .run();
}

/** Mints a staff invite token for a label or superadmin that does not have one yet. */
export function ensureStaffInviteToken(userId: string) {
  const user = findUserById(userId);
  if (!user || !accountHasLabelPrivileges(user)) return null;
  if (user.staffInviteToken) return user.staffInviteToken;
  const token = nanoid(21);
  updateUser(userId, { staffInviteToken: token });
  return token;
}

export function getLabelByStaffInviteToken(token: string) {
  const label = getDb()
    .select()
    .from(users)
    .where(
      and(
        eq(users.staffInviteToken, token),
        isNull(users.deletedAt),
        or(eq(users.plan, "label"), eq(users.role, "superadmin")),
      ),
    )
    .get();
  return label ?? null;
}

export function listStaffForLabel(labelId: string): ComposerDto[] {
  return getDb()
    .select()
    .from(users)
    .where(and(eq(users.labelId, labelId), isNull(users.deletedAt)))
    .orderBy(users.name, users.email)
    .all()
    .map(toComposerDto);
}

export function listInviteableStaff(labelId: string): ComposerDto[] {
  const staffIds = listStaffForLabel(labelId).map((s) => s.id);
  const exclude = [labelId, ...staffIds];
  // Composers on this label's projects who are not already staff (any plan).
  const rows = getDb()
    .select({ user: users })
    .from(projectMembers)
    .innerJoin(projects, eq(projects.id, projectMembers.projectId))
    .innerJoin(users, eq(users.id, projectMembers.userId))
    .where(
      and(
        eq(projects.ownerId, labelId),
        eq(users.role, "member"),
        isNull(users.deletedAt),
        notInArray(users.id, exclude),
      ),
    )
    .all();
  const byId = new Map<string, ComposerDto>();
  for (const row of rows) {
    // Skip people already staff of a different label (one membership at a time).
    if (row.user.labelId && row.user.labelId !== labelId) continue;
    if (!byId.has(row.user.id)) byId.set(row.user.id, toComposerDto(row.user));
  }
  return [...byId.values()];
}

export function addStaffToLabel(labelId: string, userId: string): { ok: true } | { ok: false; error: string } {
  const label = findUserById(labelId);
  if (!label || !accountHasLabelPrivileges(label)) {
    return { ok: false, error: "Not a label account" };
  }
  const user = findUserById(userId);
  if (!user) return { ok: false, error: "User not found" };
  if (normalizeUserRole(user.role) === "superadmin") {
    return { ok: false, error: "Cannot add that account as staff" };
  }
  if (userId === labelId) {
    return { ok: false, error: "Cannot add the label account as its own staff" };
  }
  if (user.labelId && user.labelId !== labelId) {
    return { ok: false, error: "That person is staff of another label" };
  }
  // Additive: keep their plan (free / subscriber / label), only set membership.
  updateUser(userId, { labelId });
  return { ok: true };
}

export function removeStaffFromLabel(labelId: string, userId: string) {
  const user = findUserById(userId);
  if (!user || user.labelId !== labelId) {
    return false;
  }
  updateUser(userId, { labelId: null });
  return true;
}

export function joinAsLabelStaff(labelId: string, userId: string): { ok: true } | { ok: false; error: string } {
  return addStaffToLabel(labelId, userId);
}

export function softDeleteUser(userId: string, actorId: string): { ok: true } | { ok: false; error: string } {
  if (userId === actorId) return { ok: false, error: "You cannot delete your own account" };

  const row = getDb().select().from(users).where(eq(users.id, userId)).get();
  if (!row || row.deletedAt != null) return { ok: false, error: "Not found" };
  if (normalizeUserRole(row.role) === "superadmin") {
    return { ok: false, error: "Superadmin accounts cannot be deleted" };
  }

  if (normalizeAccountPlan(row.plan, row.subscribed) === "label") {
    clearStaffForLabel(userId);
  }

  const now = Date.now();
  const db = getDb();
  db.update(users).set({ deletedAt: now }).where(eq(users.id, userId)).run();
  db.update(projects)
    .set({ deletedAt: now })
    .where(and(eq(projects.ownerId, userId), isNull(projects.deletedAt)))
    .run();
  db.delete(projectMembers).where(eq(projectMembers.userId, userId)).run();
  return { ok: true };
}

/** Clears deletedAt and restores owned projects that were trashed in the same soft-delete. */
export function restoreUser(userId: string): { ok: true; user: ReturnType<typeof toProfileDto> } | { ok: false; error: string } {
  const row = getDb().select().from(users).where(eq(users.id, userId)).get();
  if (!row || row.deletedAt == null) return { ok: false, error: "Not found" };

  const stamp = row.deletedAt;
  const db = getDb();
  db.update(users).set({ deletedAt: null }).where(eq(users.id, userId)).run();
  db.update(projects)
    .set({ deletedAt: null })
    .where(and(eq(projects.ownerId, userId), eq(projects.deletedAt, stamp)))
    .run();

  const restored = findUserById(userId);
  if (!restored) return { ok: false, error: "Not found" };
  return { ok: true, user: toProfileDto(restored) };
}

export function listArchivedProjectsForOwner(ownerId: string, ctx?: DataAccessContext): ProjectListItem[] {
  const asSuperadmin = Boolean(ctx?.globalAdmin);
  const rows = getDb()
    .select({
      id: projects.id,
      name: projects.name,
      createdAt: projects.createdAt,
      deletedAt: projects.deletedAt,
      trackCount: sql<number>`count(distinct case when ${tracks.id} is not null and ${tracks.deletedAt} is null then ${tracks.id} end)`.as(
        "track_count",
      ),
    })
    .from(projects)
    .leftJoin(tracks, eq(tracks.projectId, projects.id))
    .where(
      and(
        asSuperadmin ? sql`1=1` : eq(projects.ownerId, ownerId),
        isNotNull(projects.deletedAt),
      ),
    )
    .groupBy(projects.id)
    .orderBy(desc(projects.deletedAt))
    .all();

  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    createdAt: row.createdAt,
    trackCount: Number(row.trackCount),
    unreadCount: 0,
    ownership: "owned" as const,
    ownerName: null,
  }));
}

export function createProject(ownerId: string, name: string) {
  const db = getDb();
  const id = nanoid();
  db.insert(projects)
    .values({
      id,
      ownerId,
      name: name.trim(),
      notes: "",
      shareToken: nanoid(21),
      inviteToken: nanoid(21),
      createdAt: Date.now(),
    })
    .run();
  return getProjectById(id, { kind: "admin", includeComments: true, includeInvite: true });
}

export function getProjectById(
  id: string,
  options: {
    kind: AccessKind;
    composerId?: string;
    includeComments: boolean;
    includeInvite: boolean;
    viewerUserId?: string;
  },
): ProjectDto | null {
  const project = getDb().select().from(projects).where(eq(projects.id, id)).get();
  if (!project || project.deletedAt != null) return null;

  // Studio uploads should not sit in composer-style draft; promote any leftover drafts.
  promoteDraftVersions(project.id);

  const detail = loadProjectDetail(project, {
    composerId: options.kind === "composer" ? options.composerId : undefined,
    includeComments: options.includeComments,
    includeInvite: options.includeInvite,
    includeComposers: options.kind === "admin",
    includeArchived: true,
  });

  if (options.viewerUserId && detail) {
    const alertIds = getUnreadCommentTrackIds(options.viewerUserId, id);
    if (alertIds.size > 0) {
      detail.tracks = detail.tracks.map((track) =>
        alertIds.has(track.id) ? { ...track, hasNewComment: true } : track,
      );
      detail.archivedTracks = detail.archivedTracks.map((track) =>
        alertIds.has(track.id) ? { ...track, hasNewComment: true } : track,
      );
    }
  }

  return detail;
}

/** Legacy drafts → in review (drafts are no longer used). */
export function promoteDraftVersions(projectId: string) {
  const db = getDb();
  const trackRows = db.select({ id: tracks.id }).from(tracks).where(eq(tracks.projectId, projectId)).all();
  if (trackRows.length === 0) return;
  const ids = trackRows.map((row) => row.id);
  db.update(versions)
    .set({ status: "review_requested", unreadForAdmin: 1 })
    .where(and(inArray(versions.trackId, ids), eq(versions.status, "in_progress")))
    .run();
}

/** @deprecated Use promoteDraftVersions — kept for call sites that passed ownerId. */
export function promoteOwnerDraftVersions(projectId: string, _ownerId: string) {
  promoteDraftVersions(projectId);
}

export function getProjectByShareToken(token: string): ProjectDto | null {
  const project = getDb().select().from(projects).where(eq(projects.shareToken, token)).get();
  if (!project || project.deletedAt != null) return null;
  promoteDraftVersions(project.id);
  return loadProjectDetail(project, { includeComments: true, includeInvite: false, includeArchived: false });
}

export function updateProject(id: string, patch: { name?: string; notes?: string }) {
  const updates: Partial<typeof projects.$inferInsert> = {};
  if (patch.name !== undefined) updates.name = patch.name.trim();
  if (patch.notes !== undefined) updates.notes = patch.notes;
  if (Object.keys(updates).length) {
    getDb().update(projects).set(updates).where(eq(projects.id, id)).run();
  }
  return getProjectById(id, { kind: "admin", includeComments: true, includeInvite: true });
}

export function createTrack(projectId: string, title: string, composerId: string) {
  const id = nanoid();
  getDb()
    .insert(tracks)
    .values({
      id,
      projectId,
      composerId,
      title: title.trim(),
      createdAt: Date.now(),
    })
    .run();
  return getDb().select().from(tracks).where(eq(tracks.id, id)).get()!;
}

export function getTrack(trackId: string) {
  return getDb().select().from(tracks).where(eq(tracks.id, trackId)).get();
}

export function getTrackAccess(trackId: string, options?: { includeArchived?: boolean }) {
  const access = getDb()
    .select({
      track: tracks,
      project: projects,
    })
    .from(tracks)
    .innerJoin(projects, eq(projects.id, tracks.projectId))
    .where(eq(tracks.id, trackId))
    .get();
  if (!access) return undefined;
  if (!options?.includeArchived && access.track.deletedAt != null) return undefined;
  return access;
}

export function getTrackOwnerId(track: { composerId: string | null }, project: { ownerId: string }) {
  return track.composerId ?? project.ownerId;
}

export function isTrackOwner(
  userId: string,
  track: { composerId: string | null },
  project: { ownerId: string },
) {
  return getTrackOwnerId(track, project) === userId;
}

/** Delete, restore, and permanently remove archived tracks. */
export function canOwnTrack(
  userId: string,
  trackId: string,
  options?: { includeArchived?: boolean; globalAdmin?: boolean },
) {
  const access = getTrackAccess(trackId, options);
  if (!access) return null;
  if (options?.globalAdmin) return access;
  if (isTrackOwner(userId, access.track, access.project)) return access;
  const isStudioTrack =
    !access.track.composerId || access.track.composerId === access.project.ownerId;
  if (isStudioTrack && userIsStaffOfLabel(userId, access.project.ownerId)) return access;
  return null;
}

/** Only the track owner (composer, or admin on studio-owned tracks). */
export function canWriteTrack(
  userId: string,
  trackId: string,
  options?: { includeArchived?: boolean; globalAdmin?: boolean },
) {
  return canManageTrackMedia(userId, trackId, options);
}

/** Only the track's composer can add versions or Apple Music references. Admin may do so only on studio-owned tracks. */
export function canManageTrackMedia(
  userId: string,
  trackId: string,
  options?: { includeArchived?: boolean; globalAdmin?: boolean },
) {
  const access = getTrackAccess(trackId, options);
  if (!access) return null;
  if (!options?.includeArchived && access.track.deletedAt != null) return null;
  if (options?.globalAdmin) return { ...access, kind: "admin" as const };
  const mediaOwner = access.track.composerId ?? access.project.ownerId;
  const isStudioTrack = !access.track.composerId || access.track.composerId === access.project.ownerId;
  const isLabelStaffAdmin = isStudioTrack && userIsStaffOfLabel(userId, access.project.ownerId);
  if (mediaOwner !== userId && !isLabelStaffAdmin) return null;
  if (access.project.ownerId === userId || isLabelStaffAdmin) return { ...access, kind: "admin" as const };
  const member = getProjectAccess(access.project.id, userId, {
    globalAdmin: options?.globalAdmin,
  });
  if (member?.kind === "composer") return { ...access, kind: "composer" as const };
  return null;
}

export function isTrackApproved(trackId: string) {
  return getApprovedVersionForTrack(trackId) != null;
}

/** Sole approved mix for a track, if any. */
export function getApprovedVersionForTrack(trackId: string) {
  return (
    getDb()
      .select()
      .from(versions)
      .where(and(eq(versions.trackId, trackId), eq(versions.status, "approved")))
      .get() ?? null
  );
}

export function isTrackCommitted(trackId: string) {
  const track = getDb().select({ committedAt: tracks.committedAt }).from(tracks).where(eq(tracks.id, trackId)).get();
  return track?.committedAt != null;
}

export function commitTrack(trackId: string): { ok: true; committedAt: number } | { ok: false; error: string } {
  const track = getDb().select().from(tracks).where(eq(tracks.id, trackId)).get();
  if (!track || track.deletedAt != null) return { ok: false, error: "Track not found" };
  if (track.committedAt != null) return { ok: false, error: "Already committed" };
  if (!isTrackApproved(trackId)) return { ok: false, error: "Approve the mix before committing" };
  const stemCount = listDeliveriesForTrack(trackId).filter((row) => row.kind === "stem").length;
  if (stemCount === 0) {
    return { ok: false, error: "Upload stems before committing" };
  }
  const committedAt = Date.now();
  getDb().update(tracks).set({ committedAt }).where(eq(tracks.id, trackId)).run();
  return { ok: true, committedAt };
}

export function uncommitTrack(trackId: string): { ok: true } | { ok: false; error: string } {
  const track = getDb().select().from(tracks).where(eq(tracks.id, trackId)).get();
  if (!track || track.deletedAt != null) return { ok: false, error: "Track not found" };
  if (track.committedAt == null) return { ok: false, error: "Not committed" };
  getDb().update(tracks).set({ committedAt: null }).where(eq(tracks.id, trackId)).run();
  return { ok: true };
}

/** Mark one version as the sole approved mix on its track; siblings that were approved become review_requested. */
export function approveVersion(versionId: string) {
  const version = getVersion(versionId);
  if (!version) return null;
  if (version.status === "in_progress") return null;
  const db = getDb();
  db.update(versions)
    .set({ status: "review_requested" })
    .where(
      and(eq(versions.trackId, version.trackId), ne(versions.id, versionId), eq(versions.status, "approved")),
    )
    .run();
  db.update(versions).set({ status: "approved" }).where(eq(versions.id, versionId)).run();
  return getVersion(versionId)!;
}

export function canAccessDeliveries(userId: string, trackId: string, ctx?: DataAccessContext) {
  const access = getTrackAccess(trackId);
  if (!access) return null;
  const projectAccess = getProjectAccess(access.project.id, userId, ctx);
  if (!projectAccess) return null;
  if (projectAccess.kind === "admin") return { ...access, kind: "admin" as const };
  if (access.track.composerId === userId) return { ...access, kind: "composer" as const };
  return null;
}

export function updateTrackTitle(trackId: string, title: string) {
  getDb().update(tracks).set({ title: title.trim() }).where(eq(tracks.id, trackId)).run();
  return getTrack(trackId);
}

export function markTrackSeen(trackId: string) {
  getDb().update(versions).set({ unreadForAdmin: 0 }).where(eq(versions.trackId, trackId)).run();
}

export function markVersionSeen(versionId: string) {
  getDb().update(versions).set({ unreadForAdmin: 0 }).where(eq(versions.id, versionId)).run();
}

export function nextVersionNumber(trackId: string) {
  const row = getDb()
    .select({ max: sql<number>`max(${versions.versionNumber})`.as("max") })
    .from(versions)
    .where(eq(versions.trackId, trackId))
    .get();
  return (Number(row?.max) || 0) + 1;
}

export function createVersion(input: {
  trackId: string;
  originalFilename: string;
  storedFilename: string;
  mimeType: string;
  status?: VersionStatus;
  unreadForAdmin?: boolean;
}) {
  const id = nanoid();
  getDb()
    .insert(versions)
    .values({
      id,
      trackId: input.trackId,
      versionNumber: nextVersionNumber(input.trackId),
      status: input.status ?? "review_requested",
      originalFilename: input.originalFilename,
      storedFilename: input.storedFilename,
      mimeType: input.mimeType,
      durationSeconds: null,
      unreadForAdmin: input.unreadForAdmin ? 1 : 0,
      createdAt: Date.now(),
    })
    .run();
  return getDb().select().from(versions).where(eq(versions.id, id)).get()!;
}

export function getVersion(versionId: string) {
  return getDb().select().from(versions).where(eq(versions.id, versionId)).get();
}

export function getVersionAccess(versionId: string, options?: { includeArchived?: boolean }) {
  const access = getDb()
    .select({
      version: versions,
      track: tracks,
      project: projects,
    })
    .from(versions)
    .innerJoin(tracks, eq(tracks.id, versions.trackId))
    .innerJoin(projects, eq(projects.id, tracks.projectId))
    .where(eq(versions.id, versionId))
    .get();
  if (!access) return undefined;
  if (!options?.includeArchived && access.track.deletedAt != null) return undefined;
  return access;
}

export function updateVersion(
  versionId: string,
  patch: { status?: VersionStatus; durationSeconds?: number; unreadForAdmin?: boolean },
) {
  const updates: Partial<typeof versions.$inferInsert> = {};
  if (patch.status) updates.status = patch.status;
  if (patch.durationSeconds !== undefined) updates.durationSeconds = patch.durationSeconds;
  if (patch.unreadForAdmin !== undefined) updates.unreadForAdmin = patch.unreadForAdmin ? 1 : 0;
  if (Object.keys(updates).length) {
    getDb().update(versions).set(updates).where(eq(versions.id, versionId)).run();
  }
  return getVersion(versionId);
}

/** Move a draft version into review (sets review_requested + unread for admin). */
export function publishVersion(versionId: string) {
  const version = getVersion(versionId);
  if (!version || version.status !== "in_progress") return null;
  getDb()
    .update(versions)
    .set({ status: "review_requested", unreadForAdmin: 1 })
    .where(eq(versions.id, versionId))
    .run();
  return getVersion(versionId)!;
}

export function createComment(input: {
  versionId: string;
  authorName: string;
  authorUserId?: string | null;
  body: string;
  timestampSeconds: number;
  parentId?: string | null;
}) {
  const id = nanoid();
  getDb()
    .insert(comments)
    .values({
      id,
      versionId: input.versionId,
      parentId: input.parentId ?? null,
      authorUserId: input.authorUserId ?? null,
      authorName: input.authorName.trim(),
      body: input.body.trim(),
      timestampSeconds: input.timestampSeconds,
      resolved: 0,
      createdAt: Date.now(),
    })
    .run();
  if (!input.parentId) {
    getDb().update(versions).set({ status: "changes_requested" }).where(eq(versions.id, input.versionId)).run();
  }
  return getDb().select().from(comments).where(eq(comments.id, id)).get()!;
}

export function getComment(id: string) {
  return getDb().select().from(comments).where(eq(comments.id, id)).get();
}

export function getCommentAccess(commentId: string) {
  return getDb()
    .select({
      comment: comments,
      version: versions,
      track: tracks,
      project: projects,
    })
    .from(comments)
    .innerJoin(versions, eq(versions.id, comments.versionId))
    .innerJoin(tracks, eq(tracks.id, versions.trackId))
    .innerJoin(projects, eq(projects.id, tracks.projectId))
    .where(eq(comments.id, commentId))
    .get();
}

export function updateCommentResolved(commentId: string, resolved: boolean) {
  getDb().update(comments).set({ resolved: resolved ? 1 : 0 }).where(eq(comments.id, commentId)).run();
  return getComment(commentId);
}

export function updateCommentBody(commentId: string, body: string) {
  getDb().update(comments).set({ body: body.trim() }).where(eq(comments.id, commentId)).run();
  return getComment(commentId);
}

export function deleteComment(commentId: string) {
  const row = getComment(commentId);
  if (!row) return null;
  getDb().delete(comments).where(or(eq(comments.id, commentId), eq(comments.parentId, commentId))).run();
  return row;
}

export function listStoredFilesForTrack(trackId: string) {
  const versionFiles = getDb()
    .select({ storedFilename: versions.storedFilename })
    .from(versions)
    .where(eq(versions.trackId, trackId))
    .all()
    .map((row) => row.storedFilename);
  const deliveryFiles = getDb()
    .select({ storedFilename: trackDeliveries.storedFilename })
    .from(trackDeliveries)
    .where(eq(trackDeliveries.trackId, trackId))
    .all()
    .map((row) => row.storedFilename);
  return [...versionFiles, ...deliveryFiles];
}

export function listStoredFilesForProject(projectId: string) {
  const versionFiles = getDb()
    .select({ storedFilename: versions.storedFilename })
    .from(versions)
    .innerJoin(tracks, eq(tracks.id, versions.trackId))
    .where(eq(tracks.projectId, projectId))
    .all()
    .map((row) => row.storedFilename);
  const deliveryFiles = getDb()
    .select({ storedFilename: trackDeliveries.storedFilename })
    .from(trackDeliveries)
    .innerJoin(tracks, eq(tracks.id, trackDeliveries.trackId))
    .where(eq(tracks.projectId, projectId))
    .all()
    .map((row) => row.storedFilename);
  return [...versionFiles, ...deliveryFiles];
}

export function archiveTrack(trackId: string) {
  const track = getTrack(trackId);
  if (!track || track.deletedAt != null) return null;
  getDb()
    .update(tracks)
    .set({ deletedAt: Date.now() })
    .where(eq(tracks.id, trackId))
    .run();
  return getTrack(trackId)!;
}

export function restoreTrack(trackId: string) {
  const track = getTrack(trackId);
  if (!track || track.deletedAt == null) return null;
  getDb().update(tracks).set({ deletedAt: null }).where(eq(tracks.id, trackId)).run();
  return getTrack(trackId)!;
}

export function purgeTrack(trackId: string) {
  const track = getTrack(trackId);
  if (!track || track.deletedAt == null) return null;
  const files = listStoredFilesForTrack(trackId);
  getDb().delete(tracks).where(eq(tracks.id, trackId)).run();
  return files;
}

export function purgeArchivedTracksForProject(projectId: string, userId: string) {
  const project = getDb().select().from(projects).where(eq(projects.id, projectId)).get();
  if (!project) return { trackIds: [] as string[], files: [] as string[] };
  const archivedRows = loadProjectTrackRows(project, { archived: true }).filter((row) =>
    isTrackOwner(userId, row, project),
  );
  const trackIds = archivedRows.map((row) => row.id);
  const files: string[] = [];
  for (const trackId of trackIds) {
    const trackFiles = purgeTrack(trackId);
    if (trackFiles) files.push(...trackFiles);
  }
  return { trackIds, files };
}

export function listTrackIdsForProject(projectId: string) {
  return getDb()
    .select({ id: tracks.id })
    .from(tracks)
    .where(eq(tracks.projectId, projectId))
    .all()
    .map((row) => row.id);
}

export function countTrackVersions(trackId: string) {
  const row = getDb()
    .select({ count: sql<number>`count(*)`.as("count") })
    .from(versions)
    .where(eq(versions.trackId, trackId))
    .get();
  return Number(row?.count ?? 0);
}

export function deleteVersion(versionId: string) {
  const row = getVersion(versionId);
  if (!row) return null;
  const trackId = row.trackId;
  getDb().delete(versions).where(eq(versions.id, versionId)).run();
  renumberTrackVersions(trackId);
  return row.storedFilename;
}

/** Keep version numbers contiguous (1…n) in creation order after deletes. */
export function renumberTrackVersions(trackId: string) {
  const rows = getDb()
    .select({ id: versions.id })
    .from(versions)
    .where(eq(versions.trackId, trackId))
    .orderBy(versions.createdAt, versions.versionNumber)
    .all();
  const db = getDb();
  rows.forEach((row, index) => {
    db.update(versions)
      .set({ versionNumber: index + 1 })
      .where(eq(versions.id, row.id))
      .run();
  });
}

export function archiveProject(projectId: string) {
  const project = getDb().select().from(projects).where(eq(projects.id, projectId)).get();
  if (!project || project.deletedAt != null) return null;
  getDb()
    .update(projects)
    .set({ deletedAt: Date.now() })
    .where(eq(projects.id, projectId))
    .run();
  return getDb().select().from(projects).where(eq(projects.id, projectId)).get()!;
}

export function restoreProject(projectId: string) {
  const project = getDb().select().from(projects).where(eq(projects.id, projectId)).get();
  if (!project || project.deletedAt == null) return null;
  getDb().update(projects).set({ deletedAt: null }).where(eq(projects.id, projectId)).run();
  return getDb().select().from(projects).where(eq(projects.id, projectId)).get()!;
}

export function purgeProject(projectId: string) {
  const project = getDb().select().from(projects).where(eq(projects.id, projectId)).get();
  if (!project || project.deletedAt == null) return null;
  const files = listStoredFilesForProject(projectId);
  getDb().delete(projects).where(eq(projects.id, projectId)).run();
  return files;
}

export function purgeArchivedProjectsForOwner(ownerId: string) {
  const archived = listArchivedProjectsForOwner(ownerId);
  const trackIds: string[] = [];
  const files: string[] = [];
  for (const project of archived) {
    trackIds.push(...listTrackIdsForProject(project.id));
    const projectFiles = purgeProject(project.id);
    if (projectFiles) files.push(...projectFiles);
  }
  return { projectIds: archived.map((p) => p.id), trackIds, files };
}

export function createDelivery(input: {
  trackId: string;
  kind: DeliveryKind;
  originalFilename: string;
  storedFilename: string;
  mimeType: string;
}) {
  const id = nanoid();
  getDb()
    .insert(trackDeliveries)
    .values({
      id,
      trackId: input.trackId,
      kind: input.kind,
      originalFilename: input.originalFilename,
      storedFilename: input.storedFilename,
      mimeType: input.mimeType,
      createdAt: Date.now(),
    })
    .run();
  return getDb().select().from(trackDeliveries).where(eq(trackDeliveries.id, id)).get()!;
}

export function getDelivery(id: string) {
  return getDb().select().from(trackDeliveries).where(eq(trackDeliveries.id, id)).get();
}

export function listDeliveriesForTrack(trackId: string) {
  return getDb()
    .select()
    .from(trackDeliveries)
    .where(eq(trackDeliveries.trackId, trackId))
    .all()
    .sort((a, b) => a.createdAt - b.createdAt);
}

export function getDeliveryAccess(id: string) {
  return getDb()
    .select({
      delivery: trackDeliveries,
      track: tracks,
      project: projects,
    })
    .from(trackDeliveries)
    .innerJoin(tracks, eq(tracks.id, trackDeliveries.trackId))
    .innerJoin(projects, eq(projects.id, tracks.projectId))
    .where(eq(trackDeliveries.id, id))
    .get();
}

export function deleteDelivery(id: string) {
  const row = getDelivery(id);
  if (!row) return null;
  getDb().delete(trackDeliveries).where(eq(trackDeliveries.id, id)).run();
  return row.storedFilename;
}

export function createReference(trackId: string, url: string, title: string) {
  const id = nanoid();
  getDb()
    .insert(references)
    .values({
      id,
      trackId,
      title: title.trim(),
      url: url.trim(),
      createdAt: Date.now(),
    })
    .run();
  return getDb().select().from(references).where(eq(references.id, id)).get()!;
}

export function getReference(id: string) {
  return getDb().select().from(references).where(eq(references.id, id)).get();
}

export function deleteReference(id: string) {
  const row = getReference(id);
  if (!row) return null;
  getDb().delete(references).where(eq(references.id, id)).run();
  return row;
}

export function projectOwnedBy(projectId: string, userId: string, ctx?: DataAccessContext) {
  const project = getDb().select().from(projects).where(eq(projects.id, projectId)).get() ?? null;
  if (!project) return null;
  if (ctx?.globalAdmin) return project;
  if (project.ownerId === userId) return project;
  if (userIsStaffOfLabel(userId, project.ownerId)) return project;
  return null;
}

function notificationHref(projectId: string, trackId?: string | null) {
  const base = `/projects/${projectId}`;
  return trackId ? `${base}?track=${encodeURIComponent(trackId)}` : base;
}

function toNotificationDto(row: typeof notifications.$inferSelect): NotificationDto {
  return {
    id: row.id,
    type: row.type as NotificationType,
    projectId: row.projectId,
    trackId: row.trackId ?? null,
    versionId: row.versionId ?? null,
    title: row.title,
    body: row.body,
    createdAt: row.createdAt,
    readAt: row.readAt ?? null,
    href: notificationHref(row.projectId, row.trackId),
  };
}

export function createNotification(input: {
  userId: string;
  type: NotificationType;
  projectId: string;
  trackId?: string | null;
  versionId?: string | null;
  title: string;
  body?: string;
}) {
  const id = nanoid();
  getDb()
    .insert(notifications)
    .values({
      id,
      userId: input.userId,
      type: input.type,
      projectId: input.projectId,
      trackId: input.trackId ?? null,
      versionId: input.versionId ?? null,
      title: input.title,
      body: input.body ?? "",
      createdAt: Date.now(),
      readAt: null,
    })
    .run();
  return toNotificationDto(getDb().select().from(notifications).where(eq(notifications.id, id)).get()!);
}

export function listNotificationsForUser(userId: string, limit = 30): NotificationDto[] {
  return getDb()
    .select()
    .from(notifications)
    .where(eq(notifications.userId, userId))
    .orderBy(desc(notifications.createdAt))
    .limit(limit)
    .all()
    .map(toNotificationDto);
}

export function countUnreadNotifications(userId: string) {
  const row = getDb()
    .select({ count: sql<number>`count(*)`.as("count") })
    .from(notifications)
    .where(and(eq(notifications.userId, userId), isNull(notifications.readAt)))
    .get();
  return Number(row?.count ?? 0);
}

export function getUnreadCommentTrackIds(userId: string, projectId: string) {
  const rows = getDb()
    .select({ trackId: notifications.trackId })
    .from(notifications)
    .where(
      and(
        eq(notifications.userId, userId),
        eq(notifications.projectId, projectId),
        eq(notifications.type, "comment"),
      ),
    )
    .all();
  return new Set(rows.map((row) => row.trackId).filter((id): id is string => Boolean(id)));
}

export function markTrackCommentNotificationsRead(userId: string, trackId: string) {
  getDb()
    .delete(notifications)
    .where(
      and(
        eq(notifications.userId, userId),
        eq(notifications.trackId, trackId),
        eq(notifications.type, "comment"),
      ),
    )
    .run();
}

export function markNotificationRead(userId: string, notificationId: string) {
  getDb()
    .delete(notifications)
    .where(and(eq(notifications.id, notificationId), eq(notifications.userId, userId)))
    .run();
}

export function markAllNotificationsRead(userId: string) {
  getDb().delete(notifications).where(eq(notifications.userId, userId)).run();
}

export function getUsersForEmails(userIds: string[]) {
  const unique = [...new Set(userIds.filter(Boolean))];
  if (unique.length === 0) return [];
  return getDb().select().from(users).where(inArray(users.id, unique)).all();
}

