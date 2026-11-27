import { redirect } from "next/navigation";
import { hasLabelOrgPowers, isSuperadmin, isSuperadminLabelMode, requireUser } from "@/lib/auth";
import { findUserById, toProfileDto } from "@/lib/data";
import { ProfileForm } from "./ProfileForm";

export const dynamic = "force-dynamic";

export default async function ProfilePage() {
  const session = await requireUser();
  const user = findUserById(session.userId);
  if (!user) redirect("/login");
  const profile = toProfileDto(user);

  return (
    <div className="mx-auto max-w-md space-y-4 px-4 py-8 sm:px-6">
      <div>
        <h1 className="text-xl font-medium">Account</h1>
        <p className="mt-1 text-sm text-mute">Name, photo, email, and password.</p>
      </div>
      {profile.plan === "free" && profile.role === "member" && !profile.labelId && (
        <p className="rounded-lg border border-line bg-surface px-3 py-2 text-sm text-mute">
          Free plan — join shared projects and upload. Creating projects needs a subscription.
        </p>
      )}
      {isSuperadmin(session) && (
        <p className="rounded-lg border border-line bg-surface px-3 py-2 text-sm text-mute">
          Superadmin — use the sidebar to switch between Admin (site users and settings) and Label
          (your record label).
          {isSuperadminLabelMode(session) ? (
            <>
              {" "}
              Branding and staff are on the{" "}
              <a href="/staff" className="text-brass hover:underline">
                Label
              </a>{" "}
              page.
            </>
          ) : null}{" "}
          This profile stays personal.
        </p>
      )}
      {profile.plan === "label" && !isSuperadmin(session) && (
        <p className="rounded-lg border border-line bg-surface px-3 py-2 text-sm text-mute">
          Label plan — set your label name and logo, and manage staff, from the{" "}
          <a href="/staff" className="text-brass hover:underline">
            Label
          </a>{" "}
          page. This profile stays personal.
        </p>
      )}
      {profile.labelId && profile.role === "member" && (
        <p className="rounded-lg border border-line bg-surface px-3 py-2 text-sm text-mute">
          Staff of a label — you can open and create projects on that label&apos;s feed. Your own plan
          ({profile.planLabel.toLowerCase()}) is unchanged. Label branding is managed by the label
          account.
        </p>
      )}
      {profile.plan === "subscriber" && profile.role === "member" && !hasLabelOrgPowers(session) && (
        <p className="rounded-lg border border-line bg-surface px-3 py-2 text-sm text-mute">
          Subscriber — create projects, invite composers, and share review links.
        </p>
      )}
      <ProfileForm initial={profile} />
    </div>
  );
}
