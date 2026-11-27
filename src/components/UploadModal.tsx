"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { WORKSPACE_REFRESH_EVENT } from "@/components/NotificationBell";
import { titleFromFilename } from "@/lib/format";
import { attachPlaybackFile } from "@/lib/ffmpeg-swarm";
import { spacesEnabled, uploadVersionToSpaces } from "@/lib/upload-client";
import type { ProjectDto, ProjectListItem } from "@/lib/types";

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

/** Sidebar modal — create a new track only (versions upload from the track row). */
export function UploadModal({ open, onClose, isSuperadmin = false }: Props) {
  const pathname = usePathname();
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const pathProjectId = currentProjectIdFromPath(pathname);

  const [projects, setProjects] = useState<ProjectListItem[]>([]);
  const [projectId, setProjectId] = useState("");
  const [accessKind, setAccessKind] = useState<string>("");
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [dragging, setDragging] = useState(false);
  const [loadingProjects, setLoadingProjects] = useState(false);
  const [loadingProject, setLoadingProject] = useState(false);

  const canAddTracks = accessKind === "admin" || accessKind === "composer" || isSuperadmin;

  useEffect(() => {
    if (!open) return;
    setError("");
    setStatus("");
    setBusy(false);
    setFile(null);
    setTitle("");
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
        void (json.project as ProjectDto);
        setAccessKind(String(json.access ?? ""));
      })
      .catch((err) => {
        if (!cancelled) {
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
    if (!file || !projectId) return;
    if (!canAddTracks) {
      setError("You cannot add new tracks to this project");
      return;
    }
    const trackTitle = title.trim() || titleFromFilename(file.name);
    setBusy(true);
    setError("");
    try {
      let outTrackId = "";
      setStatus(`Uploading ${trackTitle}…`);
      if (await spacesEnabled()) {
        const json = await uploadVersionToSpaces({
          file,
          projectId,
          title: trackTitle,
          onStatus: setStatus,
        });
        outTrackId = json.trackId;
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
      }

      onClose();
      window.dispatchEvent(new Event(WORKSPACE_REFRESH_EVENT));
      router.push(`/projects/${projectId}?track=${encodeURIComponent(outTrackId)}`);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setBusy(false);
      setStatus("");
    }
  }

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4">
      <button
        type="button"
        className="absolute inset-0 bg-black/70"
        aria-label="Close"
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
            <p className="type-section">New track</p>
            <h2 id="upload-modal-title" className="text-base font-medium text-ink">
              Upload a mix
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

          {!loadingProject && projectId && !canAddTracks ? (
            <p className="text-sm text-rose-300">You cannot add new tracks to this project.</p>
          ) : null}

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
            disabled={busy || !file || !projectId || loadingProject || !canAddTracks}
            onClick={() => void confirmUpload()}
            className="type-ui rounded-md bg-brass px-3.5 py-2 text-bg disabled:opacity-40"
          >
            {busy ? "Uploading…" : "Upload track"}
          </button>
        </div>
      </div>
    </div>
  );
}
