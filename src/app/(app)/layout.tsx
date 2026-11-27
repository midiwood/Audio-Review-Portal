import type { ReactNode } from "react";
import { AppShell } from "@/components/AppShell";
import {
  canCreateProjects,
  canViewInviteCircle,
  hasLabelOrgPowers,
  isSuperadmin,
  isSuperadminAdminMode,
  requireUser,
} from "@/lib/auth";
import { findUserById, labelDisplayName, toProfileDto } from "@/lib/data";
import packageJson from "../../../package.json";

export const dynamic = "force-dynamic";

function appEnvLabel() {
  const explicit = (process.env.APP_ENV ?? "").trim().toLowerCase();
  if (explicit === "live" || explicit === "production" || explicit === "prod") return "Live";
  if (explicit === "dev" || explicit === "development" || explicit === "local") return "Dev";
  return process.env.NODE_ENV === "production" ? "Live" : "Dev";
}

export default async function AuthenticatedLayout({ children }: { children: ReactNode }) {
  const session = await requireUser();
  const row = findUserById(session.userId);
  const profile = row ? toProfileDto(row) : null;

  let orgLogoUrl: string | null = null;
  let orgName: string | null = null;
  if (hasLabelOrgPowers(session) && row) {
    orgLogoUrl = profile?.labelLogoUrl ?? null;
    orgName = labelDisplayName(row);
  } else if (session.plan === "staff" && session.labelId) {
    const label = findUserById(session.labelId);
    if (label) {
      const labelProfile = toProfileDto(label);
      orgLogoUrl = labelProfile.labelLogoUrl;
      orgName = labelDisplayName(label);
    }
  }

  const adminMode = isSuperadminAdminMode(session);

  return (
    <AppShell
      name={session.name}
      avatarUrl={profile?.avatarUrl ?? null}
      orgLogoUrl={adminMode ? null : orgLogoUrl}
      orgName={adminMode ? null : orgName}
      showSettings={adminMode}
      showStaff={hasLabelOrgPowers(session)}
      showPeople={canViewInviteCircle(session)}
      showLibrary={canCreateProjects(session)}
      workspaceMode={isSuperadmin(session) ? session.workspaceMode : null}
      appVersion={packageJson.version}
      appEnvLabel={appEnvLabel()}
      userId={session.userId}
      isSuperadmin={isSuperadmin(session)}
    >
      {children}
    </AppShell>
  );
}
