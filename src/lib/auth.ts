import { getIronSession, type SessionOptions } from "iron-session";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { findUserById, normalizeAccountPlan, normalizeUserRole } from "@/lib/data";
import type { AccountPlan, PlanLabel, SuperadminWorkspaceMode, UserRole } from "@/lib/types";

export type WorkspaceMode = SuperadminWorkspaceMode;

export type SessionUser = {
  userId: string;
  email: string;
  name: string;
  role: UserRole;
  plan: AccountPlan;
  /** Staff membership — label whose feed this user can open/create on. */
  labelId: string | null;
  subscribed: boolean;
  /**
   * Superadmin only: Admin = site dashboard + any project;
   * Label = own record label only. Non-superadmins always get "label" (unused).
   */
  workspaceMode: SuperadminWorkspaceMode;
};

/** Passed into data helpers so global admin bypass is session-mode-aware. */
export type AccessContext = {
  globalAdmin?: boolean;
};

type SessionData = {
  userId: string;
  workspaceMode?: SuperadminWorkspaceMode;
};

export function getSessionOptions(): SessionOptions {
  const password = process.env.AUTH_SECRET;
  if (!password || password.length < 32) {
    throw new Error("AUTH_SECRET must be set and at least 32 characters");
  }
  return {
    cookieName: "arp_session",
    password,
    cookieOptions: {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
    },
  };
}

export function isSuperadmin(user: Pick<SessionUser, "role">) {
  return user.role === "superadmin";
}

export function isSuperadminAdminMode(user: Pick<SessionUser, "role" | "workspaceMode">) {
  return user.role === "superadmin" && user.workspaceMode === "admin";
}

export function isSuperadminLabelMode(user: Pick<SessionUser, "role" | "workspaceMode">) {
  return user.role === "superadmin" && user.workspaceMode === "label";
}

export function canCreateProjects(user: Pick<SessionUser, "role" | "plan" | "subscribed" | "labelId">) {
  if (user.role === "superadmin") return true;
  if (user.labelId) return true; // staff can create on the label feed
  return user.plan === "subscriber" || user.plan === "label" || user.subscribed;
}

/** Label / subscriber / staff invite circle (not the site-admin Users dashboard). */
export function canViewInviteCircle(user: Pick<SessionUser, "role" | "plan" | "subscribed" | "workspaceMode" | "labelId">) {
  if (isSuperadminAdminMode(user)) return false;
  return canCreateProjects(user);
}

/**
 * Own-label org powers: branding, staff, Label nav.
 * Superadmin only while in Label mode; Label plan always.
 */
export function hasLabelOrgPowers(user: Pick<SessionUser, "plan" | "role" | "workspaceMode">) {
  if (user.plan === "label") return true;
  return isSuperadminLabelMode(user);
}

/** @deprecated Prefer hasLabelOrgPowers — kept as alias during migration. */
export function isLabelAccount(user: Pick<SessionUser, "plan" | "role" | "workspaceMode">) {
  return hasLabelOrgPowers(user);
}

export function isLabelStaff(user: Pick<SessionUser, "labelId">) {
  return Boolean(user.labelId);
}

/**
 * Project owner id for creates.
 * Free staff create under the label; subscribers/labels create under themselves.
 */
export function projectOwnerIdFor(user: Pick<SessionUser, "userId" | "plan" | "labelId" | "subscribed">) {
  const ownPlan = user.plan === "subscriber" || user.plan === "label" || user.subscribed;
  if (!ownPlan && user.labelId) return user.labelId;
  return user.userId;
}

export function accessContextFor(
  user: Pick<SessionUser, "role" | "workspaceMode"> | null | undefined,
): AccessContext {
  if (!user) return {};
  return { globalAdmin: isSuperadminAdminMode(user) };
}

export function planLabel(user: Pick<SessionUser, "role" | "plan" | "subscribed">): PlanLabel {
  if (user.role === "superadmin") return "Superadmin";
  if (user.plan === "label") return "Label";
  if (user.plan === "subscriber" || user.subscribed) return "Subscriber";
  return "Free member";
}

export async function getSession() {
  return getIronSession<SessionData>(await cookies(), getSessionOptions());
}

export async function getSessionUser(): Promise<SessionUser | null> {
  const session = await getSession();
  if (!session.userId) return null;
  const user = findUserById(session.userId);
  if (!user) return null;
  const role = normalizeUserRole(user.role);
  const plan = role === "superadmin" ? ("subscriber" as const) : normalizeAccountPlan(user.plan, user.subscribed);
  const workspaceMode: SuperadminWorkspaceMode =
    role === "superadmin" ? (session.workspaceMode === "label" ? "label" : "admin") : "label";
  return {
    userId: user.id,
    email: user.email,
    name: user.name || user.email.split("@")[0],
    role,
    plan,
    labelId: user.labelId ?? null,
    subscribed: plan !== "free" || role === "superadmin",
    workspaceMode,
  };
}

export async function requireUser(): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  return user;
}

export async function requireSuperadmin(): Promise<SessionUser> {
  const user = await requireUser();
  if (!isSuperadmin(user)) redirect("/projects");
  return user;
}

/** Site admin dashboard — Superadmin in Admin mode only. */
export async function requireSuperadminAdmin(): Promise<SessionUser> {
  const user = await requireSuperadmin();
  if (!isSuperadminAdminMode(user)) redirect("/projects");
  return user;
}

export function homePathFor(user: SessionUser) {
  if (isSuperadminAdminMode(user)) return "/settings/users";
  return "/projects";
}

export async function saveLogin(userId: string) {
  const session = await getSession();
  session.userId = userId;
  const user = findUserById(userId);
  if (user && normalizeUserRole(user.role) === "superadmin") {
    session.workspaceMode = "admin";
  } else {
    delete session.workspaceMode;
  }
  await session.save();
}

export async function setWorkspaceMode(mode: WorkspaceMode) {
  const session = await getSession();
  if (!session.userId) return false;
  const user = findUserById(session.userId);
  if (!user || normalizeUserRole(user.role) !== "superadmin") return false;
  session.workspaceMode = mode;
  await session.save();
  return true;
}
