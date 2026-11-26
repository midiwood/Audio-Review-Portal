"use client";

import { useState } from "react";
import type { SuperadminWorkspaceMode } from "@/lib/types";

export function WorkspaceModeSwitch({
  mode,
}: {
  mode: SuperadminWorkspaceMode;
}) {
  const [busy, setBusy] = useState(false);
  const nextMode: SuperadminWorkspaceMode = mode === "admin" ? "label" : "admin";
  const label = mode === "admin" ? "Enter Label" : "Admin";

  return (
    <button
      type="button"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        try {
          const res = await fetch("/api/auth/workspace-mode", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ mode: nextMode }),
          });
          const json = (await res.json().catch(() => ({}))) as {
            error?: string;
            redirectTo?: string;
          };
          if (!res.ok) {
            console.error(json.error ?? "Could not switch mode");
            setBusy(false);
            return;
          }
          // Full load so the shell picks up the new session mode (soft nav can leave it stale).
          window.location.assign(
            json.redirectTo ?? (nextMode === "admin" ? "/settings/users" : "/projects"),
          );
        } catch {
          setBusy(false);
        }
      }}
      className="type-ui w-full rounded-md border border-line px-3 py-2 text-left text-mute hover:bg-surface-2 hover:text-ink disabled:opacity-40"
    >
      {busy ? "Switching…" : label}
    </button>
  );
}
