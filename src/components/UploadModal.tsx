"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { WORKSPACE_REFRESH_EVENT } from "@/components/NotificationBell";
import { titleFromFilename } from "@/lib/format";
import { attachPlaybackFile } from "@/lib/ffmpeg-swarm";
import { spacesEnabled, uploadVersionToSpaces } from "@/lib/upload-client";
import type { ProjectDto, ProjectListItem, TrackDto } from "@/lib/types";

type Mode = "new" | "version" | null;

type Props = {
  open: boolean;
  onClose: () => void;
  userId: string;
  isSuperadmin?: boolean;
};

function isAudioFile(file: File) {
  return file.type.startsWith("audio/") || /\.(mp3|wav|flac|aac|m4a|ogg|aiff|aif)$/i.test(file.name);
}

function currentProjectIdFromPath(pathname: string) {
  const match = /^\/projects\/([^/]+)$/.exec(pathname);
  return match?.[1] ?? "";
}

function canOwnTrackOnProject(
  track: TrackDto,
  project: ProjectDto,
  userId: string,
  accessKind: string,
  isSuperadmin: boolean,
) {
  if (isSuperadmin) return true;
  const ownerId = track.composerId ?? project.ownerId;
  if (ownerId === userId) return true;
  return accessKind === "admin" && ownerId === project.ownerId;
}

export function UploadModal({ open, onClose, userId, isSuperadmin = false }: Props) {
  const pathname = usePathname();
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const pathProjectId = currentProjectIdFromPath(pathname);

  const [projects, setProjects] = useState<ProjectListItem[]>([]);
  const [projectId, setProjectId] = useState("");
  const [project, setProject] = useState<ProjectDto | null>(null);
  const [accessKind, setAccessKind] = useState<string>("");
  const [file, setFile] = useState<File | null>(null);
  const [mode, setMode] = useState<Mode>(null);
  const [title, setTitle] = useState("");
  const [trackId, setTrackId] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [dragging, setDragging] = useState(false);
  const [loadingProjects, setLoadingProjects] = useState(false);
  const [loadingProject, setLoadingProject] = useState(false);

  const versionTargets = useMemo(() => {
    if (!project) return [];
    return project.tracks
      .filter(
        (t) =>
          canOwnTrackOnProject(t, project, userId, accessKind, isSuperadmin) &&
          !t.versions.some((row) => row.status === "approved"),
      )
      .map((t) => ({ id: t.id, title: t.title }));
  }, [project, userId, accessKind, isSuperadmin]);

  const canAddTracks = accessKind === "admin" || accessKind === "composer" || isSuperadmin;

  useEffect(() => {
    if (!open) return;
    setError("");
    setStatus("");
    setBusy(false);
    setFile(null);
    setMode(null);
    setTitle("");
    setTrackId("");
    if (inputRef.current) inputRef.current.value = "";

    let cancelled = false;
    setLoadingProjects(true);
    void fetch("/api/projects")
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok) throw new Error(json.error ?? "Could not load projects");
        if (cancelled) return;
        const list = (json.projects ?? []) as ProjectListItem[];
        setProjects(list);
        const preferred =
          (pathProjectId && list.some((p) => p.id === pathProjectId) && pathProjectId) ||
          list[0]?.id ||
          "";
        setProjectId(preferred);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Could not load projects");
      })
      .finally(() => {
        if (!cancelled) setLoadingProjects(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, pathProjectId]);

  useEffect(() => {
    if (!open || !projectId) {
      setProject(null);
      setAccessKind("");
      return;
    }
    let cancelled = false;
    setLoadingProject(true);
    setError("");
    void fetch(`/api/projects/${projectId}`)
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok) throw new Error(json.error ?? "Could not load project");
        if (cancelled) return;
        setProject(json.project as ProjectDto);
        setAccessKind(String(json.access ?? ""));
      })
      .catch((err) => {
        if (!cancelled) {
          setProject(null);
          setAccessKind("");
          setError(err instanceof Error ? err.message : "Could not load project");
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingProject(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, projectId]);

  useEffect(() => {
    if (mode === "version" && versionTargets.length === 0) {
      setMode(null);
      setTrackId("");
      return;
    }
    if (mode === "version" && trackId && !versionTargets.some((t) => t.id === trackId)) {
      setTrackId(versionTargets[0]?.id ?? "");
    }
    if (mode === "version" && !trackId && versionTargets[0]) {
      setTrackId(versionTargets[0].id);
    }
  }, [mode, versionTargets, trackId]);

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape" && !busy) onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, busy, onClose]);

  function takeFile(next: File | null) {
    if (!next || !isAudioFile(next)) {
      if (next) setError("Please choose an audio file");
      return;
    }
    setError("");
    setFile(next);
    setTitle(titleFromFilename(next.name));
  }

  async function confirmUpload() {
    if (!file || !projectId || !project || !mode) return;
    if (mode === "new" && !canAddTracks) {
      setError("You cannot add new tracks to this project");
      return;
    }
    if (mode === "version") {
      if (!trackId || !versionTargets.some((t) => t.id === trackId)) {
        setError("Choose a track that can accept a new version");
        return;
      }
    }
    const trackTitle = title.trim() || titleFromFilename(file.name);
    setBusy(true);
    setError("");
    try {
      let outTrackId = trackId;
      let outVersionId = "";
      if (mode === "version") {
        setStatus(`Uploading version to track…`);
        if (await spacesEnabled()) {
          const json = await uploadVersionToSpaces({
            file,
            projectId,
            trackId,
            onStatus: setStatus,
          });
          outTrackId = json.trackId;
          outVersionId = json.version.id;
        } else {
          const data = new FormData();
          data.set("projectId", projectId);
          data.set("trackId", trackId);
          setStatus(`Converting ${file.name} to MP3…`);
          await attachPlaybackFile(data, file, (ratio) => {
            setStatus(`Converting… ${Math.round(ratio * 100)}%`);
          });
          setStatus(`Uploading…`);
          const res = await fetch("/api/upload", { method: "POST", body: data });
          const json = await res.json();
          if (!res.ok) throw new Error(json.error ?? "Upload failed");
          outTrackId = json.trackId;
          outVersionId = json.version.id;
        }
      } else {
        setStatus(`Uploading ${trackTitle}…`);
        if (await spacesEnabled()) {
          const json = await uploadVersionToSpaces({
            file,
            projectId,
            title: trackTitle,
            onStatus: setStatus,
          });
          outTrackId = json.trackId;
          outVersionId = json.version.id;
        } else {
          const data = new FormData();
          data.set("projectId", projectId);
          data.set("title", trackTitle);
          setStatus(`Converting ${trackTitle} to MP3…`);
          await attachPlaybackFile(data, file, (ratio) => {
            setStatus(`Converting… ${Math.round(ratio * 100)}%`);
          });
          setStatus(`Uploading ${trackTitle}…`);
          const res = await fetch("/api/upload", { method: "POST", body: data });
          const json = await res.json();
          if (!res.ok) throw new Error(json.error ?? "Upload failed");
          outTrackId = json.trackId;
          outVersionId = json.version.id;
        }
      }

      onClose();
      window.dispatchEvent(new Event(WORKSPACE_REFRESH_EVENT));
      router.push(`/projects/${projectId}?track=${encodeURIComponent(outTrackId)}`);
      router.refresh();
      void outVersionId;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setBusy(false);
      setStatus("");
    }
  }

  if (!open) return null;

  const confirmLabel =
    mode === "version"
      ? `Upload version${trackId ? ` to ${versionTargets.find((t) => t.id === trackId)?.title ?? "track"}` : ""}`
      : mode === "new"
        ? `Upload new track${title.trim() ? ` “${title.trim()}”` : ""}`
        : "Choose new track or new version";

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4">
      <button
        type="button"
        className="absolute inset-0 bg-black/70"
        aria-label="Close upload"
        disabled={busy}
        onClick={() => {
          if (!busy) onClose();
        }}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="upload-modal-title"
        className="relative z-10 flex max-h-[90dvh] w-full max-w-md flex-col overflow-hidden rounded-t-2xl border border-line bg-surface shadow-2xl sm:rounded-2xl"
      >
        <div className="flex items-center justify-between border-b border-line px-4 py-3">
          <div>
            <p className="type-section">Upload</p>
            <h2 id="upload-modal-title" className="text-base font-medium text-ink">
              Add audio
            </h2>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="type-ui rounded-md px-2 py-1 text-mute hover:text-ink disabled:opacity-40"
          >
            Close
          </button>
        </div>

        <div className="space-y-4 overflow-y-auto px-4 py-4">
          <label className="block space-y-1.5">
            <span className="type-section">Project</span>
            <select
              value={projectId}
              disabled={busy || loadingProjects || projects.length === 0}
              onChange={(e) => setProjectId(e.target.value)}
              className="w-full rounded-md border border-line bg-bg px-3 py-2 text-sm outline-none focus:border-brass disabled:opacity-40"
            >
              {projects.length === 0 ? (
                <option value="">{loadingProjects ? "Loading…" : "No projects available"}</option>
              ) : (
                projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))
              )}
            </select>
          </label>

          <div className="space-y-1.5">
            <span className="type-section">Audio file</span>
            <button
              type="button"
              disabled={busy}
              onClick={() => inputRef.current?.click()}
              onDragEnter={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={(e) => {
                if (e.currentTarget.contains(e.relatedTarget as Node)) return;
                setDragging(false);
              }}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                const next = e.dataTransfer.files?.[0];
                takeFile(next ?? null);
              }}
              className={`flex w-full flex-col items-center justify-center gap-1 rounded-lg border border-dashed px-3 py-6 text-center transition disabled:opacity-40 ${
                dragging
                  ? "border-brass bg-brass-dim text-brass"
                  : "border-line bg-bg text-mute hover:border-brass hover:text-ink"
              }`}
            >
              {file ? (
                <>
                  <span className="text-sm font-medium text-ink">{file.name}</span>
                  <span className="text-xs">Click or drop to replace</span>
                </>
              ) : (
                <>
                  <span className="text-sm font-medium">Drop audio or choose a file</span>
                  <span className="text-xs">MP3, WAV, FLAC, AIFF…</span>
                </>
              )}
            </button>
            <input
              ref={inputRef}
              type="file"
              accept="audio/*"
              className="sr-only"
              tabIndex={-1}
              onChange={(e) => {
                takeFile(e.target.files?.[0] ?? null);
                e.target.value = "";
              }}
            />
          </div>

          <div className="space-y-2">
            <p className="type-section">This file is</p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={busy || loadingProject || !project || !canAddTracks}
                onClick={() => setMode("new")}
                className={`type-ui rounded-md border px-3 py-2.5 disabled:opacity-40 ${
                  mode === "new"
                    ? "border-brass bg-brass-dim text-brass"
                    : "border-line bg-bg text-mute hover:border-brass hover:text-ink"
                }`}
              >
                New track
              </button>
              <button
                type="button"
                disabled={busy || loadingProject || !project || versionTargets.length === 0}
                title={versionTargets.length === 0 ? "No open tracks accept a new version" : undefined}
                onClick={() => setMode("version")}
                className={`type-ui rounded-md border px-3 py-2.5 disabled:opacity-40 ${
                  mode === "version"
                    ? "border-brass bg-brass-dim text-brass"
                    : "border-line bg-bg text-mute hover:border-brass hover:text-ink"
                }`}
              >
                New version
              </button>
            </div>
          </div>

          {mode === "new" && (
            <label className="block space-y-1.5">
              <span className="type-section">Track title</span>
              <input
                value={title}
                disabled={busy}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full rounded-md border border-line bg-bg px-3 py-2 text-sm outline-none focus:border-brass disabled:opacity-40"
                placeholder="Track title"
              />
            </label>
          )}

          {mode === "version" && (
            <label className="block space-y-1.5">
              <span className="type-section">Track</span>
              <select
                value={trackId}
                disabled={busy || versionTargets.length === 0}
                onChange={(e) => setTrackId(e.target.value)}
                className="w-full rounded-md border border-line bg-bg px-3 py-2 text-sm outline-none focus:border-brass disabled:opacity-40"
              >
                {versionTargets.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title}
                  </option>
                ))}
              </select>
            </label>
          )}

          {error && <p className="text-sm text-rose-300">{error}</p>}
          {status && <p className="text-sm text-mute">{status}</p>}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-line px-4 py-3">
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="type-ui rounded-md px-3 py-2 text-mute hover:text-ink disabled:opacity-40"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={
              busy ||
              !file ||
              !projectId ||
              !mode ||
              loadingProject ||
              (mode === "new" && !canAddTracks) ||
              (mode === "version" && !trackId)
            }
            onClick={() => void confirmUpload()}
            className="type-ui rounded-md bg-brass px-3.5 py-2 text-bg disabled:opacity-40"
          >
            {busy ? "Uploading…" : "Confirm upload"}
          </button>
        </div>
        <p className="px-4 pb-3 text-[11px] text-mute">{confirmLabel}</p>
      </div>
    </div>
  );
}
