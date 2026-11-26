"use client";

import { useMemo, useState } from "react";
import type { InviteCirclePersonDto } from "@/lib/types";

function Avatar({ url, name }: { url: string | null; name: string }) {
  const initial = name.slice(0, 1).toUpperCase();
  if (url) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={url} alt="" className="h-9 w-9 rounded-full object-cover" />;
  }
  return (
    <span className="flex h-9 w-9 items-center justify-center rounded-full bg-surface-2 text-sm text-ink">
      {initial}
    </span>
  );
}

export function PeoplePanel({ initial }: { initial: InviteCirclePersonDto[] }) {
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return initial;
    return initial.filter(
      (person) =>
        person.name.toLowerCase().includes(q) ||
        person.email.toLowerCase().includes(q) ||
        person.projectNames.some((name) => name.toLowerCase().includes(q)),
    );
  }, [initial, query]);

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-mute">
          {initial.length} {initial.length === 1 ? "person" : "people"} invited across your projects
        </p>
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search name, email, project…"
          className="w-full rounded-md border border-line bg-surface px-3 py-2 text-sm outline-none focus:border-brass sm:max-w-xs"
        />
      </div>

      {filtered.length === 0 ? (
        <p className="rounded-xl border border-line bg-surface px-4 py-8 text-center text-sm text-mute">
          {initial.length === 0
            ? "No one has joined a project invite yet. Share a project invite link to build your circle."
            : "No people match this search."}
        </p>
      ) : (
        <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">
          {filtered.map((person) => (
            <li key={person.id} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex min-w-0 items-center gap-3">
                <Avatar url={person.avatarUrl} name={person.name} />
                <div className="min-w-0">
                  <p className="truncate font-medium text-ink">{person.name}</p>
                  <p className="truncate text-sm text-mute">{person.email}</p>
                </div>
              </div>
              <div className="min-w-0 sm:max-w-[55%] sm:text-right">
                <p className="text-xs text-mute">
                  {person.projectCount} project{person.projectCount === 1 ? "" : "s"}
                  <span className="mx-1.5 text-line">·</span>
                  {person.planLabel}
                </p>
                <p className="truncate text-sm text-mute" title={person.projectNames.join(", ")}>
                  {person.projectNames.join(", ")}
                </p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
