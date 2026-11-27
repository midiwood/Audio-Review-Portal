import { redirect } from "next/navigation";
import { LibraryTrackList } from "@/components/LibraryTrackList";
import { accessContextFor, canCreateProjects, requireUser } from "@/lib/auth";
import { listTracksForUser } from "@/lib/data";

export const dynamic = "force-dynamic";

export default async function LibraryPage() {
  const user = await requireUser();
  if (!canCreateProjects(user)) redirect("/projects");

  const ctx = accessContextFor(user);
  const tracks = listTracksForUser(user.userId, ctx);

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
      <div>
        <h1 className="text-xl font-medium text-ink">Library</h1>
        <p className="mt-1 text-sm text-mute">
          Approved tracks across your projects — play here, or jump into the project.
        </p>
      </div>
      <LibraryTrackList tracks={tracks} />
    </div>
  );
}
