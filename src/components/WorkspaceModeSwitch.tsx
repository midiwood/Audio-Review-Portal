"use client";

import { useState } from "react";
import type { SuperadminWorkspaceMode } from "@/lib/types";

export function WorkspaceModeSwitch({
  mode,
}: {
  mode: SuperadminWorkspaceMode;
}) {
  const [busy, setBusy] = useState(false);
  const isAdmin = mode === "admin";

  async function switchTo(nextMode: SuperadminWorkspaceMode) {
    if (busy || nextMode === mode) return;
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
  }

  return (
    <div
      role="group"
      aria-label="Workspace mode"
      className={`relative grid grid-cols-2 rounded-full border border-line bg-bg p-0.5 ${
        busy ? "opacity-60" : ""
      }`}
    >
      <span
        aria-hidden
        className={`pointer-events-none absolute inset-y-0.5 w-[calc(50%-2px)] rounded-full bg-brass-dim shadow-sm transition-transform duration-200 ease-out ${
          isAdmin ? "translate-x-0.5" : "translate-x-[calc(100%+2px)]"
        }`}
      />
      <button
        type="button"
        disabled={busy}
        aria-pressed={isAdmin}
        onClick={() => void switchTo("admin")}
        className={`type-ui relative z-10 rounded-full px-2.5 py-1.5 text-center transition-colors disabled:opacity-40 ${
          isAdmin ? "text-brass" : "text-mute hover:text-ink"
        }`}
      >
        Admin
      </button>
      <button
        type="button"
        disabled={busy}
        aria-pressed={!isAdmin}
        onClick={() => void switchTo("label")}
        className={`type-ui relative z-10 rounded-full px-2.5 py-1.5 text-center transition-colors disabled:opacity-40 ${
          !isAdmin ? "text-brass" : "text-mute hover:text-ink"
        }`}
      >
        Label
      </button>
    </div>
  );
}
