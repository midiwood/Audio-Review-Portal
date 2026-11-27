"use client";

import { useEffect, useRef, useState, type DragEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { DeliveryDto } from "@/lib/types";

export type ApprovedFinalInfo = {
  label: string;
  filename: string;
  href: string;
};

type Props = {
  trackId: string;
  deliveries: DeliveryDto[];
  canUpload: boolean;
  canDownloadZip?: boolean;
  busy?: boolean;
  /** Hide the section title when revealed from a track-row button. */
  compact?: boolean;
  committed?: boolean;
  canCommit?: boolean;
  approvedFinal?: ApprovedFinalInfo | null;
  onUploadStems: (files: File[]) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onCommittedChange?: () => Promise<void> | void;
};

function DownloadIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden>
      <path d="M12 3v10.2L8.4 9.6 7 11l5 5 5-5-1.4-1.4-3.6 3.6V3h-2Zm-7 16v2h14v-2H5Z" />
    </svg>
  );
}

function UploadIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden>
      <path d="M11 16V7.8L8.4 10.4 7 9l5-5 5 5-1.4 1.4L13 7.8V16h-2Zm-6 3v2h14v-2H5Z" />
    </svg>
  );
}

function FileRow({
  name,
  href,
  canRemove,
  onRemove,
}: {
  name: string;
  href: string;
  canRemove?: boolean;
  onRemove?: () => void;
}) {
  return (
    <li className="flex items-center gap-1 rounded-md border border-line bg-surface px-2 py-1.5">
      <span className="min-w-0 flex-1 truncate text-sm" title={name}>
        {name}
      </span>
      <a
        href={href}
        download={name}
        className="inline-flex shrink-0 items-center justify-center rounded-md bg-brass p-1.5 text-bg hover:brightness-110"
        aria-label={`Download ${name}`}
        title="Download"
      >
        <DownloadIcon className="h-3.5 w-3.5" />
      </a>
      {canRemove && onRemove ? (
        <button
          type="button"
          onClick={() => onRemove()}
          className="shrink-0 rounded-md px-1.5 py-1 text-mute hover:text-rose-300"
          aria-label={`Remove ${name}`}
          title="Remove"
        >
          ×
        </button>
      ) : null}
    </li>
  );
}

function StemDropZone({
  disabled,
  onFiles,
}: {
  disabled?: boolean;
  onFiles: (files: FileList | null) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  function onDragEnter(e: DragEvent) {
    e.preventDefault();
    setDragging(true);
  }
  function onDragOver(e: DragEvent) {
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
    setDragging(true);
  }
  function onDragLeave(e: DragEvent) {
    if (e.currentTarget.contains(e.relatedTarget as Node)) return;
    setDragging(false);
  }
  function onDrop(e: DragEvent) {
    e.preventDefault();
    setDragging(false);
    onFiles(e.dataTransfer.files);
  }

  return (
    <div>
      <button
        type="button"
        disabled={disabled}
        onClick={() => inputRef.current?.click()}
        onDragEnter={onDragEnter}
        onDragOver={onDragOver}
        onDragLeave={onDragLeave}
        onDrop={onDrop}
        className={`flex w-full flex-col items-center justify-center gap-1 rounded-lg border border-dashed px-2 py-4 text-mute transition-colors disabled:opacity-40 ${
          dragging ? "border-brass bg-brass-dim text-brass" : "border-line bg-surface hover:border-brass hover:text-ink"
        }`}
        aria-label="Drop or choose stems"
      >
        <UploadIcon className="h-4 w-4" />
        <span className="text-xs font-medium tracking-[0.14em] uppercase">Add stems</span>
      </button>
      <input
        ref={inputRef}
        type="file"
        accept="audio/*,.zip"
        multiple
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(e) => {
          onFiles(e.target.files);
          e.target.value = "";
        }}
      />
    </div>
  );
}

function FileGroup({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <div className="space-y-1">
      <p className="type-section">{title}</p>
      <ul className="space-y-1">{children}</ul>
    </div>
  );
}

export function DeliveryPanel({
  trackId,
  deliveries,
  canUpload,
  canDownloadZip,
  busy,
  compact,
  committed = false,
  canCommit = false,
  approvedFinal,
  onUploadStems,
  onDelete,
  onCommittedChange,
}: Props) {
  const [zipping, setZipping] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [commitBusy, setCommitBusy] = useState(false);
  const legacyFinals = deliveries.filter((item) => item.kind === "final");
  const stems = deliveries.filter((item) => item.kind === "stem");
  const showCommit = canCommit && !committed && stems.length > 0;
  const showUncommit = canCommit && committed;
  const hasPackageFiles = Boolean(approvedFinal) || deliveries.length > 0;

  useEffect(() => {
    if (!confirmOpen) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setConfirmOpen(false);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [confirmOpen]);

  function pickStems(files: FileList | null) {
    const list = files ? Array.from(files) : [];
    if (list.length) void onUploadStems(list);
  }

  async function commitPackage() {
    setCommitBusy(true);
    try {
      const res = await fetch(`/api/tracks/${trackId}/commit`, { method: "POST" });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(json.error ?? "Could not commit");
      setConfirmOpen(false);
      await onCommittedChange?.();
    } catch (err) {
      window.alert(err instanceof Error ? err.message : "Could not commit");
    } finally {
      setCommitBusy(false);
    }
  }

  async function uncommitPackage() {
    if (!confirm("Uncommit this package? Versions and files can be edited again.")) return;
    setCommitBusy(true);
    try {
      const res = await fetch(`/api/tracks/${trackId}/commit`, { method: "DELETE" });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(json.error ?? "Could not uncommit");
      await onCommittedChange?.();
    } catch (err) {
      window.alert(err instanceof Error ? err.message : "Could not uncommit");
    } finally {
      setCommitBusy(false);
    }
  }

  async function downloadAll() {
    setZipping(true);
    try {
      const res = await fetch(`/api/tracks/${trackId}/deliveries/zip`);
      if (!res.ok) {
        const json = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(json.error ?? "Could not download zip");
      }
      const blob = await res.blob();
      const cd = res.headers.get("Content-Disposition") ?? "";
      const match = /filename="([^"]+)"/.exec(cd);
      const filename = match?.[1] ?? "package.zip";
      const href = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = href;
      link.download = filename;
      link.click();
      URL.revokeObjectURL(href);
    } catch (err) {
      window.alert(err instanceof Error ? err.message : "Could not download zip");
    } finally {
      setZipping(false);
    }
  }

  const zipButton =
    canDownloadZip && hasPackageFiles ? (
      <button
        type="button"
        disabled={zipping || busy}
        onClick={() => void downloadAll()}
        className="type-ui inline-flex items-center gap-1 rounded-md bg-brass px-2 py-1 text-bg hover:brightness-110 disabled:opacity-40"
        title={zipping ? "Zipping…" : "Download package"}
        aria-label={zipping ? "Zipping" : "Download package"}
      >
        <DownloadIcon className="h-3.5 w-3.5" />
        {zipping ? "…" : "Zip"}
      </button>
    ) : null;

  return (
    <section className={`space-y-3 ${compact ? "px-1 py-1" : "rounded-lg border border-line p-3"}`}>
      <div className={`flex flex-wrap items-center gap-2 ${compact ? "justify-end" : "justify-between"}`}>
        {!compact ? (
          <h3 className="type-section">{committed ? "Package locked" : "Package"}</h3>
        ) : null}
        <div className="flex flex-wrap items-center gap-2">
          {zipButton}
          {showCommit ? (
            <button
              type="button"
              disabled={busy || commitBusy}
              onClick={() => setConfirmOpen(true)}
              className="type-ui rounded-md bg-brass px-2.5 py-1 text-bg hover:brightness-110 disabled:opacity-40"
            >
              Commit package
            </button>
          ) : null}
          {showUncommit ? (
            <button
              type="button"
              disabled={busy || commitBusy}
              onClick={() => void uncommitPackage()}
              className="type-ui rounded-md border border-line px-2.5 py-1 text-mute hover:border-brass hover:text-brass disabled:opacity-40"
            >
              Uncommit
            </button>
          ) : null}
        </div>
      </div>

      {!compact && showCommit ? (
        <p className="text-xs text-mute">
          Locks the approved mix and stems when you&apos;re sure this is the delivery set.
        </p>
      ) : null}
      {!compact && committed ? (
        <p className="text-xs text-mute">Package is frozen. Zip download still works.</p>
      ) : null}

      {canUpload ? <StemDropZone disabled={busy} onFiles={pickStems} /> : null}

      {!hasPackageFiles && !canUpload ? <p className="text-xs text-mute">None yet.</p> : null}

      {(approvedFinal || legacyFinals.length > 0 || stems.length > 0) && (
        <div className="space-y-3">
          {(approvedFinal || legacyFinals.length > 0) && (
            <FileGroup title="Final">
              {approvedFinal ? (
                <FileRow
                  name={`${approvedFinal.label} · ${approvedFinal.filename}`}
                  href={approvedFinal.href}
                />
              ) : null}
              {legacyFinals.map((item) => (
                <FileRow
                  key={item.id}
                  name={item.originalFilename}
                  href={`/api/deliveries/${item.id}`}
                  canRemove={canUpload}
                  onRemove={() => void onDelete(item.id)}
                />
              ))}
            </FileGroup>
          )}
          {stems.length > 0 && (
            <FileGroup title="Stems">
              {stems.map((item) => (
                <FileRow
                  key={item.id}
                  name={item.originalFilename}
                  href={`/api/deliveries/${item.id}`}
                  canRemove={canUpload}
                  onRemove={() => void onDelete(item.id)}
                />
              ))}
            </FileGroup>
          )}
        </div>
      )}

      {confirmOpen &&
        createPortal(
          <div
            className="fixed inset-0 z-[90] flex items-center justify-center bg-black/55 p-4"
            onClick={() => !commitBusy && setConfirmOpen(false)}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="commit-dialog-title"
              className="w-full max-w-sm rounded-xl border border-line bg-surface p-4 shadow-xl"
              onClick={(e) => e.stopPropagation()}
            >
              <h3 id="commit-dialog-title" className="text-base font-medium text-ink">
                Commit this package?
              </h3>
              <p className="mt-1 text-sm text-mute">
                Locks the approved mix and stems. Anyone with access can still download Zip.
              </p>
              <ul className="mt-3 overflow-hidden rounded-lg border border-line bg-bg text-sm">
                <li className="flex items-center justify-between gap-3 border-b border-line px-3 py-2">
                  <span className="text-mute">Approved mix</span>
                  <span className="font-medium text-ink">{approvedFinal?.label ?? "—"}</span>
                </li>
                <li className="flex items-center justify-between gap-3 px-3 py-2">
                  <span className="text-mute">Stems</span>
                  <span className="font-medium text-ink">
                    {stems.length} file{stems.length === 1 ? "" : "s"}
                  </span>
                </li>
              </ul>
              <div className="mt-4 flex justify-end gap-2">
                <button
                  type="button"
                  disabled={commitBusy}
                  onClick={() => setConfirmOpen(false)}
                  className="type-ui rounded-md px-3 py-1.5 text-mute hover:text-ink disabled:opacity-40"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={commitBusy}
                  onClick={() => void commitPackage()}
                  className="type-ui rounded-md border border-brass bg-brass px-3 py-1.5 text-bg hover:brightness-110 disabled:opacity-40"
                >
                  {commitBusy ? "Committing…" : "Commit"}
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </section>
  );
}
