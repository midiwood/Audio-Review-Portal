import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { StaffJoinForm } from "./StaffJoinForm";
import { getSessionUser } from "@/lib/auth";
import {
  getLabelByStaffInviteToken,
  joinAsLabelStaff,
  labelDisplayName,
  toProfileDto,
} from "@/lib/data";

export const dynamic = "force-dynamic";

export default async function StaffJoinPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const label = getLabelByStaffInviteToken(token);
  if (!label) notFound();

  const profile = toProfileDto(label);
  const labelName = labelDisplayName(label);
  const session = await getSessionUser();

  if (session) {
    const alreadyHere = session.labelId === label.id;
    if (alreadyHere) redirect("/projects");

    const result = joinAsLabelStaff(label.id, session.userId);
    if (result.ok) redirect("/projects");

    return (
      <div className="flex min-h-screen items-center justify-center px-4">
        <div className="w-full max-w-sm space-y-6">
          <div>
            <p className="type-brand">Audio Review</p>
            <h1 className="mt-2 text-3xl font-medium">Couldn&apos;t join</h1>
            <p className="mt-2 text-sm text-mute">
              Signed in as {session.email}. {result.error}
            </p>
          </div>
          <Link href="/projects" className="type-ui inline-flex text-brass hover:underline">
            Back to projects
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen items-center justify-center px-4">
      <div className="w-full max-w-sm space-y-8">
        <div className="flex items-center gap-3">
          {profile.labelLogoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={profile.labelLogoUrl} alt="" className="h-12 w-12 rounded-lg object-cover" />
          ) : null}
          <div>
            <p className="type-brand">Audio Review</p>
            <h1 className="mt-1 text-3xl font-medium">Staff invite</h1>
          </div>
        </div>
        <StaffJoinForm token={token} labelName={labelName} />
      </div>
    </div>
  );
}
