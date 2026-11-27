"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { WaveformPlayer } from "@/components/player/WaveformPlayer";
import { audioUrl } from "@/lib/audio-format";
import { formatTime } from "@/lib/format";
import type { LibraryTrackDto } from "@/lib/types";

export function LibraryTrackList({ tracks }: { tracks: LibraryTrackDto[] }) {
  const [projectFilter, setProjectFilter] = useState<string>("all");
  const [activeId, setActiveId] = useState<string | null>(null);
  const [keepPlaying, setKeepPlaying] = useState(false);

  const projects = useMemo(() => {
    const byId = new Map<string, string>();
    for (const track of tracks) {
      if (!byId.has(track.projectId)) byId.set(track.projectId, track.projectName);
    }
    return [...byId.entries()]
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
  }, [tracks]);

  const filtered = useMemo(() => {
    if (projectFilter === "all") return tracks;
    return tracks.filter((track) => track.projectId === projectFilter);
  }, [tracks, projectFilter]);

  function playTrack(id: string) {
    if (id === activeId && keepPlaying) {
      setKeepPlaying(false);
      return;
    }
    setActiveId(id);
    setKeepPlaying(true);
  }

  useEffect(() => {
    if (activeId && !filtered.some((track) => track.id === activeId)) {
      setActiveId(null);
      setKeepPlaying(false);
    }
  }, [activeId, filtered]);

  useEffect(() => {
    function isTypingTarget(el: EventTarget | null) {
      if (!(el instanceof HTMLElement)) return false;
      if (el.isContentEditable) return true;
      const tag = el.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
      return Boolean(el.closest("input, textarea, select, [contenteditable='true']"));
    }

    function onKey(e: KeyboardEvent) {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (isTypingTarget(e.target)) return;
      if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
      if (filtered.length === 0) return;

      e.preventDefault();
      const delta = e.key === "ArrowUp" ? -1 : 1;
      const idx = activeId ? filtered.findIndex((track) => track.id === activeId) : -1;
      const nextIdx = idx < 0 ? (delta > 0 ? 0 : filtered.length - 1) : idx + delta;
      if (nextIdx < 0 || nextIdx >= filtered.length) return;
      const next = filtered[nextIdx];
      setActiveId(next.id);
      if (keepPlaying) setKeepPlaying(true);
      window.requestAnimationFrame(() => {
        document
          .querySelector(`[data-track-id="${next.id}"]`)
          ?.scrollIntoView({ block: "nearest", behavior: "smooth" });
      });
    }

    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [activeId, filtered, keepPlaying]);

  if (tracks.length === 0) {
    return (
      <p className="text-sm text-mute">
        No approved tracks yet. Approve a mix in a{" "}
        <Link href="/projects" className="text-brass hover:underline">
          project
        </Link>{" "}
        and it will show up here.
      </p>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <label className="type-ui text-mute" htmlFor="library-project-filter">
          Project
        </label>
        <select
          id="library-project-filter"
          value={projectFilter}
          onChange={(e) => {
            setProjectFilter(e.target.value);
            setActiveId(null);
            setKeepPlaying(false);
          }}
          className="rounded-md border border-line bg-bg px-3 py-1.5 text-sm text-ink outline-none focus:border-brass"
        >
          <option value="all">All projects ({tracks.length})</option>
          {projects.map((project) => {
            const count = tracks.filter((t) => t.projectId === project.id).length;
            return (
              <option key={project.id} value={project.id}>
                {project.name} ({count})
              </option>
            );
          })}
        </select>
      </div>

      {filtered.length === 0 ? (
        <p className="text-sm text-mute">No approved tracks in this project.</p>
      ) : (
        <ul className="space-y-1.5">
          {filtered.map((track) => {
            const selected = activeId === track.id;
            const playing = selected && keepPlaying;
            const clips = [{ id: track.versionId, url: audioUrl(track.versionId), comments: [] }];
            return (
              <li
                key={track.id}
                data-track-id={track.id}
                className={`flex h-14 items-center gap-3 overflow-hidden rounded-lg border px-2.5 transition sm:gap-4 sm:px-3 ${
                  selected
                    ? "border-brass/50 bg-surface shadow-[0_0_0_1px_rgba(212,160,84,0.2)]"
                    : "border-line bg-surface"
                }`}
              >
                <button
                  type="button"
                  onClick={() => playTrack(track.id)}
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition ${
                    playing ? "bg-brass text-bg" : "bg-surface-2 text-ink hover:bg-brass-dim hover:text-brass"
                  }`}
                  aria-label={playing ? `Pause ${track.title}` : `Play ${track.title}`}
                >
                  {playing ? (
                    <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 fill-current" aria-hidden>
                      <path d="M7 5h4v14H7V5Zm6 0h4v14h-4V5Z" />
                    </svg>
                  ) : (
                    <svg viewBox="0 0 24 24" className="ml-0.5 h-3.5 w-3.5 fill-current" aria-hidden>
                      <path d="M8 5.14v13.72L19 12 8 5.14Z" />
                    </svg>
                  )}
                </button>

                <p
                  className={`w-[8.5rem] shrink-0 truncate text-sm font-medium sm:w-40 md:w-52 ${
                    selected ? "text-brass" : "text-ink"
                  }`}
                  title={track.title}
                >
                  {track.title}
                </p>

                <p
                  className="hidden w-28 shrink-0 truncate text-xs text-mute sm:block md:w-40"
                  title={track.projectName}
                >
                  {track.projectName}
                </p>

                <div className="min-h-0 min-w-0 flex-1 self-stretch py-2.5">
                  <WaveformPlayer
                    inline
                    live={selected}
                    clips={clips}
                    activeId={track.versionId}
                    autoplay={playing}
                    onTime={() => {}}
                    onPlaying={(isPlaying) => {
                      if (selected) setKeepPlaying(isPlaying);
                    }}
                    onActivate={() => playTrack(track.id)}
                  />
                </div>

                <span className="type-mono w-10 shrink-0 text-right text-mute">
                  {track.durationSeconds != null ? formatTime(track.durationSeconds) : "—"}
                </span>

                {track.committedAt != null ? (
                  <span className="type-ui hidden shrink-0 rounded-full bg-emerald-950/60 px-1.5 py-0.5 text-emerald-300 sm:inline-flex">
                    Committed
                  </span>
                ) : null}

                <Link
                  href={track.href}
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-mute hover:bg-surface-2 hover:text-brass"
                  title={`Open in ${track.projectName}`}
                  aria-label={`Open ${track.title} in ${track.projectName}`}
                >
                  <svg viewBox="0 0 24 24" className="h-4 w-4 fill-current" aria-hidden>
                    <path d="M14 3h7v7h-2V6.41l-9.29 9.3-1.42-1.42 9.3-9.29H14V3ZM5 5h6v2H7v10h10v-4h2v6H5V5Z" />
                  </svg>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
