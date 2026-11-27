"use client";

import { useState } from "react";
import type { DeliveryDto } from "@/lib/types";

function DownloadIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden>
      <path d="M12 3v10.2L8.4 9.6 7 11l5 5 5-5-1.4-1.4-3.6 3.6V3h-2Zm-7 16v2h14v-2H5Z" />
    </svg>
  );
}

function LockIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden>
      <path d="M17 8h-1V6a4 4 0 1 0-8 0v2H7a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V10a2 2 0 0 0-2-2Zm-7-2a2 2 0 1 1 4 0v2h-4V6Zm5 8.7V17h-4v-2.3a2 2 0 1 1 4 0Z" />
    </svg>
  );
}

function ChevronIcon({ className, open }: { className?: string; open?: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={`${className ?? ""} transition-transform ${open ? "rotate-180" : ""}`}
      fill="currentColor"
      aria-hidden
    >
      <path d="M7 10l5 5 5-5H7z" />
    </svg>
  );
}

const chip =
  "type-ui inline-flex h-6 min-w-0 flex-1 items-center justify-center gap-0.5 rounded border border-line bg-bg px-1.5 text-[10px] font-semibold tracking-wide text-mute transition hover:border-brass hover:text-brass disabled:opacity-40";
const chipGhost =
  "type-ui inline-flex h-6 w-full min-w-0 items-center justify-center gap-0.5 rounded border border-dashed border-line bg-transparent px-1.5 text-[10px] font-semibold tracking-wide text-mute transition hover:border-brass hover:text-brass";
const chipGhostActive =
  "type-ui inline-flex h-6 w-full min-w-0 items-center justify-center gap-0.5 rounded border border-brass bg-brass-dim px-1.5 text-[10px] font-semibold tracking-wide text-brass transition";
const packageBtn =
  "type-ui flex h-6 w-full items-center gap-1 whitespace-nowrap rounded border border-line bg-bg px-1.5 text-[10px] font-semibold tracking-wide text-mute transition hover:border-brass hover:text-brass";
const packageBtnOpen =
  "type-ui flex h-6 w-full items-center gap-1 whitespace-nowrap rounded border border-brass bg-brass-dim px-1.5 text-[10px] font-semibold tracking-wide text-brass transition";

type Props = {
  trackId?: string;
  deliveries: DeliveryDto[];
  originalHref?: string;
  originalFilename?: string;
  /** Owner (or anyone) may open the package drawer. */
  showPackage?: boolean;
  /** Owner can add/remove files inside the drawer. */
  canUpload?: boolean;
  /** Package is locked (committed). */
  committed?: boolean;
  canDownloadZip?: boolean;
  packageOpen?: boolean;
  onTogglePackage?: () => void;
  layout?: "row" | "rail";
};

/**
 * Files meta-rail:
 * 1) Instant downloads (WAV from approved mix / Zip package)
 * 2) One Package control — stems upload + commit live inside
 */
export function TrackDownloadControls({
  trackId,
  deliveries,
  originalHref,
  originalFilename,
  showPackage = false,
  canUpload = false,
  committed = false,
  canDownloadZip = false,
  packageOpen = false,
  onTogglePackage,
  layout = "row",
}: Props) {
  const [zipping, setZipping] = useState(false);
  const stems = deliveries.filter((item) => item.kind === "stem");
  // Approved mix is the final — WAV chip downloads that original.
  const wavHref = originalHref;
  const wavName = originalFilename;
  const hasStems = stems.length > 0;
  const stemCount = stems.length;
  const showZip = canDownloadZip && (hasStems || Boolean(originalHref));
  const showDownloads = Boolean(wavHref || showZip);

  if (!showPackage && !showDownloads) return null;

  const rail = layout === "rail";

  async function downloadAll() {
    if (!trackId || (!hasStems && !originalHref)) return;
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

  if (!rail) {
    return (
      <div className="flex shrink-0 items-center gap-0.5" data-no-activate>
        {showPackage && onTogglePackage && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onTogglePackage();
            }}
            className={`type-ui rounded px-1.5 py-1 transition ${
              packageOpen ? "bg-brass-dim text-brass" : "text-mute hover:bg-surface-2 hover:text-ink"
            }`}
            aria-expanded={packageOpen}
            title="Package"
          >
            Package{hasStems ? ` · ${stemCount}` : ""}
          </button>
        )}
      </div>
    );
  }

  const emptyUpload = showPackage && canUpload && !hasStems && !committed;

  return (
    <div className="flex w-full min-w-0 flex-col gap-1" data-no-activate>
      {showDownloads ? (
        <div className="flex w-full min-w-0 items-center gap-0.5">
          {wavHref ? (
            <a
              href={wavHref}
              download={wavName}
              className={chip}
              title={wavName ? `Download ${wavName}` : "Download WAV"}
              aria-label="Download WAV"
              onClick={(e) => e.stopPropagation()}
            >
              WAV
            </a>
          ) : null}

          {showZip ? (
            <button
              type="button"
              disabled={zipping}
              onClick={(e) => {
                e.stopPropagation();
                void downloadAll();
              }}
              className={chip}
              title={zipping ? "Preparing zip…" : "Download package (approved mix + stems)"}
              aria-label={zipping ? "Preparing zip" : "Download package"}
            >
              <DownloadIcon className="h-2.5 w-2.5" />
              <span>{zipping ? "…" : "Zip"}</span>
            </button>
          ) : null}
        </div>
      ) : null}

      {showPackage && onTogglePackage ? (
        emptyUpload ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onTogglePackage();
            }}
            className={packageOpen ? chipGhostActive : chipGhost}
            title="Add stems"
            aria-label="Add stems"
            aria-expanded={packageOpen}
          >
            <span className="leading-none">+</span>
            <span>Add stems</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onTogglePackage();
            }}
            className={packageOpen ? packageBtnOpen : packageBtn}
            title={
              committed
                ? `Locked package${stemCount ? ` · ${stemCount} stem${stemCount === 1 ? "" : "s"}` : ""}`
                : `Package${stemCount ? ` · ${stemCount} stem${stemCount === 1 ? "" : "s"}` : ""}`
            }
            aria-label={committed ? "Open locked package" : "Open package"}
            aria-expanded={packageOpen}
          >
            {committed ? <LockIcon className="h-2.5 w-2.5 shrink-0" /> : null}
            <span className="min-w-0 flex-1 truncate text-left">
              {committed ? "Locked" : "Package"}
            </span>
            {stemCount > 0 ? (
              <span className="shrink-0 tabular-nums opacity-70">{stemCount}</span>
            ) : null}
            <ChevronIcon className="h-3 w-3 shrink-0 opacity-70" open={packageOpen} />
          </button>
        )
      ) : null}
    </div>
  );
}
