import { CreateProjectForm } from "@/components/CreateProjectForm";
import { DeleteProjectButton } from "@/components/DeleteProjectButton";
import { ProjectTrash } from "@/components/ProjectTrash";
import {
  accessContextFor,
  canCreateProjects,
  hasLabelOrgPowers,
  isSuperadminAdminMode,
  projectOwnerIdFor,
  requireUser,
} from "@/lib/auth";
import { listArchivedProjectsForOwner, listProjectsForUser } from "@/lib/data";
import { formatDate } from "@/lib/format";
import type { ProjectListItem } from "@/lib/types";
import Link from "next/link";

function ProjectList({
  projects,
  showDelete,
  showOwner = false,
  canDeleteStaffProjects = false,
}: {
  projects: ProjectListItem[];
  showDelete: boolean;
  showOwner?: boolean;
  canDeleteStaffProjects?: boolean;
}) {
  if (projects.length === 0) return null;
  return (
    <ul className="divide-y divide-line">
      {projects.map((project) => {
        const isStaffProject = project.ownership === "label";
        const allowDelete = showDelete || (canDeleteStaffProjects && isStaffProject);
        return (
          <li key={project.id} className="group flex items-center gap-1">
            <Link
              href={`/projects/${project.id}`}
              className="flex min-w-0 flex-1 flex-col gap-0.5 py-3 hover:text-brass sm:flex-row sm:items-baseline sm:justify-between sm:gap-3"
            >
              <span className="flex min-w-0 flex-col gap-1">
                <span className="flex min-w-0 items-center gap-2">
                  <span className="truncate font-medium text-ink group-hover:text-brass">{project.name}</span>
                  {project.unreadCount > 0 && (
                    <span className="type-ui shrink-0 rounded-full bg-brass px-1.5 py-0.5 text-bg">
                      {project.unreadCount}
                    </span>
                  )}
                </span>
                {showOwner ? (
                  <span className="flex min-w-0 flex-wrap items-center gap-2">
                    {project.ownerName ? (
                      <span className="truncate text-xs text-mute" title={`Shared by ${project.ownerName}`}>
                        {project.ownerName}
                      </span>
                    ) : null}
                    {isStaffProject ? (
                      <span
                        className="type-ui shrink-0 rounded-full border border-violet-400/40 bg-violet-950/50 px-2 py-0.5 font-medium text-violet-200"
                        title={`You are staff of ${project.ownerName ?? "this label"}`}
                      >
                        Staff
                      </span>
                    ) : null}
                  </span>
                ) : null}
              </span>
              <span className="shrink-0 text-xs text-mute">
                {project.trackCount} track{project.trackCount === 1 ? "" : "s"} · {formatDate(project.createdAt)}
              </span>
            </Link>
            {allowDelete && <DeleteProjectButton projectId={project.id} projectName={project.name} />}
          </li>
        );
      })}
    </ul>
  );
}

export default async function ProjectsPage() {
  const user = await requireUser();
  const ctx = accessContextFor(user);
  const projects = listProjectsForUser(user.userId, ctx);
  const owned = projects.filter((p) => p.ownership === "owned");
  const labelFeed = projects.filter((p) => p.ownership === "label");
  const shared = projects.filter((p) => p.ownership === "shared");
  const sharedWithMe = [...labelFeed, ...shared].sort((a, b) => b.createdAt - a.createdAt);
  const canCreate = canCreateProjects(user);
  const feedOwnerId = projectOwnerIdFor(user);
  // Trash is always the caller's own feed — never the site-wide archive, even in Admin mode.
  const archived = canCreate ? listArchivedProjectsForOwner(feedOwnerId) : [];
  const bothEmpty = owned.length === 0 && sharedWithMe.length === 0;
  const isStaff = Boolean(user.labelId);
  const labelOrg = hasLabelOrgPowers(user);
  const adminMode = isSuperadminAdminMode(user);

  const ownedTitle = adminMode ? "All projects" : labelOrg ? "Label projects" : "My projects";

  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-8 sm:px-6">
      {canCreate && <CreateProjectForm />}

      {bothEmpty ? (
        <p className="text-sm text-mute">
          {isStaff
            ? "No label projects yet. Create one to start the feed, or wait for your label to add projects."
            : canCreate
              ? adminMode
                ? "Browse any project for support, or create one. Switch to Label mode for your own label branding and staff."
                : labelOrg
                  ? "Create a project for your label feed. Invite composers and add staff from the Label page."
                  : "Create a project to invite composers and share a client review link."
              : "Free plan: when a studio invites you, shared projects appear here. Creating your own projects needs a subscription."}
        </p>
      ) : (
        <>
          {owned.length > 0 && (
            <section className="space-y-1">
              <h2 className="type-section">{ownedTitle}</h2>
              <ProjectList projects={owned} showDelete={canCreate} />
            </section>
          )}

          {owned.length === 0 && !canCreate && (
            <p className="text-sm text-mute">
              Creating projects needs a subscription. You can still open shared projects you were invited to.
            </p>
          )}

          {sharedWithMe.length > 0 && (
            <section className="space-y-1">
              <h2 className="type-section">Shared with me</h2>
              <ProjectList
                projects={sharedWithMe}
                showDelete={false}
                showOwner
                canDeleteStaffProjects={canCreate}
              />
            </section>
          )}
        </>
      )}

      {canCreate && <ProjectTrash projects={archived} />}
    </div>
  );
}
