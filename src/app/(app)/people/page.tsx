import { redirect } from "next/navigation";
import { canViewInviteCircle, projectOwnerIdFor, requireUser } from "@/lib/auth";
import { listInviteCircleForOwner } from "@/lib/data";
import type { InviteCirclePersonDto } from "@/lib/types";
import { PeoplePanel } from "./PeoplePanel";

export const dynamic = "force-dynamic";

export default async function PeoplePage() {
  const session = await requireUser();
  if (!canViewInviteCircle(session)) redirect("/projects");

  const ownerId = projectOwnerIdFor(session);
  const people = listInviteCircleForOwner(ownerId) as InviteCirclePersonDto[];

  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-8 sm:px-6">
      <div>
        <h1 className="text-xl font-medium">People</h1>
        <p className="mt-1 text-sm text-mute">
          Everyone who has joined any of your projects via invite. You can re-add them from a
          project&apos;s invite panel.
        </p>
      </div>
      <PeoplePanel initial={people} />
    </div>
  );
}
