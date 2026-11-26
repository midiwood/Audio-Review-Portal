import { notFound } from "next/navigation";
import { ReviewWorkspace } from "@/components/review/ReviewWorkspace";
import { accessContextFor, isSuperadminAdminMode, requireUser } from "@/lib/auth";
import { getProjectAccess, getProjectById } from "@/lib/data";

export default async function ProjectPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ track?: string }>;
}) {
  const user = await requireUser();
  const ctx = accessContextFor(user);
  const { id } = await params;
  const { track: trackId } = await searchParams;
  const access = getProjectAccess(id, user.userId, ctx);
  if (!access) notFound();
  const project = getProjectById(id, {
    kind: access.kind,
    composerId: user.userId,
    includeComments: true,
    includeInvite: access.kind === "admin",
    viewerUserId: user.userId,
  });
  if (!project) notFound();

  return (
    <ReviewWorkspace
      mode={access.kind}
      project={project}
      ownerName={user.name}
      userId={user.userId}
      isSuperadmin={isSuperadminAdminMode(user)}
      initialTrackId={trackId}
      embedded
    />
  );
}
