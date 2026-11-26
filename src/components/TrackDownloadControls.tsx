"use client";

import type { DeliveryDto } from "@/lib/types";

function DownloadIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden>
      <path d="M12 3v10.2L8.4 9.6 7 11l5 5 5-5-1.4-1.4-3.6 3.6V3h-2Zm-7 16v2h14v-2H5Z" />
    </svg>
  );
}

type Props = {
  deliveries: DeliveryDto[];
  /** Preview / mp3 download for the current version. */
  previewHref?: string;
  previewFilename?: string;
  /** Show Finals & Stems expand control (upload and/or existing files). */
  showDeliveries?: boolean;
  deliveriesOpen?: boolean;
  onToggleDeliveries?: () => void;
  /** Stacked controls for the track meta rail. */
  layout?: "row" | "rail";
};

/** Preview MP3 + Finals expand control. */
export function TrackDownloadControls({
  deliveries,
  previewHref,
  previewFilename,
  showDeliveries = false,
  deliveriesOpen = false,
  onToggleDeliveries,
  layout = "row",
}: Props) {
  const hasDeliveries = deliveries.length > 0;
  if (!previewHref && !showDeliveries) return null;

  const rail = layout === "rail";

  return (
    <div
      className={rail ? "flex w-full min-w-0 flex-col gap-1" : "flex shrink-0 items-center gap-0.5"}
      data-no-activate
    >
      {previewHref && (
        <a
          href={previewHref}
          download={previewFilename}
          className={
            rail
              ? "type-ui inline-flex h-7 w-full min-w-0 items-center justify-center gap-1.5 rounded-md border border-line bg-bg px-2 text-mute hover:border-brass hover:text-brass"
              : "inline-flex h-6 w-6 items-center justify-center rounded text-mute hover:bg-surface-2 hover:text-brass"
          }
          title="Download preview (MP3)"
          aria-label="Download preview MP3"
          onClick={(e) => e.stopPropagation()}
        >
          <DownloadIcon className={rail ? "h-3 w-3 shrink-0" : "h-3 w-3"} />
          {rail ? <span>MP3</span> : null}
        </a>
      )}

      {showDeliveries && onToggleDeliveries && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleDeliveries();
          }}
          className={
            rail
              ? `type-ui inline-flex h-7 w-full min-w-0 items-center justify-between gap-1 rounded-md border px-2 transition ${
                  deliveriesOpen
                    ? "border-brass bg-brass-dim text-brass"
                    : "border-line bg-bg text-mute hover:border-brass hover:text-ink"
                }`
              : `type-ui inline-flex h-6 items-center gap-1 rounded px-1.5 transition ${
                  deliveriesOpen
                    ? "bg-brass-dim text-brass"
                    : "text-mute hover:bg-surface-2 hover:text-ink"
                }`
          }
          aria-expanded={deliveriesOpen}
          title="Finals & stems"
        >
          <span className="min-w-0 truncate">{rail ? "Finals" : "Finals & stems"}</span>
          {hasDeliveries && !rail ? (
            <span className="tabular-nums text-[10px] opacity-70">{deliveries.length}</span>
          ) : null}
          <svg
            viewBox="0 0 24 24"
            className={`h-2.5 w-2.5 shrink-0 fill-current opacity-70 transition-transform ${
              deliveriesOpen ? "rotate-180" : ""
            }`}
            aria-hidden
          >
            <path d="M7 10l5 5 5-5H7z" />
          </svg>
        </button>
      )}
    </div>
  );
}
