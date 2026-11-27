"use client";

import { useEffect, useMemo, useState } from "react";
import type { ComposerDto } from "@/lib/types";

type Props = {
  labelName: string;
  initialToken: string | null;
};

function looksLikeEmail(value: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

export function StaffPanel({ labelName, initialToken }: Props) {
  const [staff, setStaff] = useState<ComposerDto[]>([]);
  const [inviteable, setInviteable] = useState<ComposerDto[]>([]);
  const [token, setToken] = useState(initialToken);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");

  async function reload() {
    const res = await fetch("/api/label/staff");
    const json = await res.json();
    if (!res.ok) throw new Error(json.error ?? "Could not load staff");
    setStaff(json.staff ?? []);
    setInviteable(json.inviteable ?? []);
    if (json.staffInviteToken) setToken(json.staffInviteToken);
  }

  useEffect(() => {
    void reload().catch((err) => setError(err instanceof Error ? err.message : "Could not load staff"));
  }, []);

  const queryNorm = query.trim().toLowerCase();
  const filteredInviteable = useMemo(() => {
    if (!queryNorm) return inviteable;
    return inviteable.filter(
      (person) =>
        person.name.toLowerCase().includes(queryNorm) || person.email.toLowerCase().includes(queryNorm),
    );
  }, [inviteable, queryNorm]);

  const emailQuery = looksLikeEmail(query.trim()) ? query.trim().toLowerCase() : "";
  const emailAlreadyStaff = emailQuery
    ? staff.some((person) => person.email.toLowerCase() === emailQuery)
    : false;
  const emailInInviteable = emailQuery
    ? inviteable.some((person) => person.email.toLowerCase() === emailQuery)
    : false;
  const showEmailAdd = Boolean(emailQuery) && !emailAlreadyStaff;

  async function copyInvite() {
    if (!token) return;
    const url = `${window.location.origin}/staff-join/${token}`;
    await navigator.clipboard.writeText(url);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  }

  async function addStaff(payload: { userId?: string; email?: string }) {
    const busyKey = payload.userId ?? payload.email ?? "add";
    setBusy(busyKey);
    setError("");
    try {
      const res = await fetch("/api/label/staff", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Could not add staff");
      setStaff(json.staff ?? []);
      setInviteable(json.inviteable ?? []);
      setQuery("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add staff");
    } finally {
      setBusy("");
    }
  }

  async function removeStaff(userId: string, name: string) {
    if (!confirm(`Remove ${name} from staff? They will lose access to label projects.`)) return;
    setBusy(userId);
    setError("");
    try {
      const res = await fetch("/api/label/staff", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Could not remove staff");
      setStaff(json.staff ?? []);
      setInviteable(json.inviteable ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not remove staff");
    } finally {
      setBusy("");
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-medium">Staff</h2>
        <p className="mt-1 text-sm text-mute">
          People on {labelName}&apos;s feed. Staff keep their own plan (free, subscriber, or label) and also get
          access to every project on this label.
        </p>
      </div>

      {error && <p className="text-sm text-rose-300">{error}</p>}

      <div className="space-y-2 rounded-xl border border-line bg-surface p-4">
        <p className="type-section">Invite link</p>
        <p className="text-sm text-mute">Anyone with the link can join as staff of this label.</p>
        <button
          type="button"
          disabled={!token}
          onClick={() => void copyInvite()}
          className="type-ui rounded-md border border-line px-3 py-2 text-mute hover:border-brass hover:text-ink disabled:opacity-40"
        >
          {copied ? "Staff invite link copied" : "Copy staff invite link"}
        </button>
      </div>

      <section className="space-y-2">
        <h2 className="type-section">Add staff</h2>
        <p className="text-sm text-mute">
          Search by name, or enter an email to add an existing account (any plan). New people can use the invite
          link.
        </p>
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (emailQuery && !emailAlreadyStaff) {
              void addStaff({ email: emailQuery });
              return;
            }
            if (filteredInviteable.length === 1) {
              void addStaff({ userId: filteredInviteable[0].id });
            }
          }}
        >
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search name or email…"
            className="w-full rounded-md border border-line bg-bg px-3 py-2 text-sm outline-none focus:border-brass"
            autoComplete="off"
          />
        </form>

        <ul className="max-h-64 space-y-0.5 overflow-y-auto rounded-xl border border-line bg-surface p-1">
          {filteredInviteable.map((person) => (
            <li key={person.id}>
              <button
                type="button"
                disabled={Boolean(busy)}
                onClick={() => void addStaff({ userId: person.id })}
                className="flex w-full items-center gap-3 rounded-md px-3 py-2 text-left hover:bg-surface-2 disabled:opacity-40"
              >
                {person.avatarUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={person.avatarUrl} alt="" className="h-8 w-8 rounded-full object-cover" />
                ) : (
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-surface-2 text-xs">
                    {person.name.slice(0, 1).toUpperCase()}
                  </span>
                )}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{person.name}</span>
                  <span className="block truncate text-xs text-mute">{person.email}</span>
                </span>
                <span className="shrink-0 text-xs text-brass">
                  {busy === person.id ? "…" : "Add"}
                </span>
              </button>
            </li>
          ))}

          {showEmailAdd && !emailInInviteable ? (
            <li>
              <button
                type="button"
                disabled={Boolean(busy)}
                onClick={() => void addStaff({ email: emailQuery })}
                className="flex w-full items-center gap-3 rounded-md px-3 py-2 text-left hover:bg-surface-2 disabled:opacity-40"
              >
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-surface-2 text-xs text-mute">
                  @
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{emailQuery}</span>
                  <span className="block text-xs text-mute">Add existing account by email</span>
                </span>
                <span className="shrink-0 text-xs text-brass">
                  {busy === emailQuery ? "…" : "Add"}
                </span>
              </button>
            </li>
          ) : null}

          {emailAlreadyStaff ? (
            <li className="px-3 py-2 text-xs text-mute">Already on staff</li>
          ) : null}

          {!queryNorm && inviteable.length === 0 ? (
            <li className="px-3 py-2 text-xs text-mute">
              Enter an email to add someone with an account, or share the invite link for new people.
            </li>
          ) : null}

          {queryNorm && filteredInviteable.length === 0 && !showEmailAdd && !emailAlreadyStaff ? (
            <li className="px-3 py-2 text-xs text-mute">
              No matches. Try a full email, or send the invite link.
            </li>
          ) : null}
        </ul>
      </section>

      <section className="space-y-2">
        <h2 className="type-section">Current staff</h2>
        {staff.length === 0 ? (
          <p className="text-sm text-mute">No staff yet.</p>
        ) : (
          <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
            {staff.map((person) => (
              <li key={person.id} className="flex items-center gap-3 px-4 py-3">
                {person.avatarUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={person.avatarUrl} alt="" className="h-8 w-8 rounded-full object-cover" />
                ) : (
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-surface-2 text-xs">
                    {person.name.slice(0, 1).toUpperCase()}
                  </span>
                )}
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{person.name}</p>
                  <p className="truncate text-sm text-mute">{person.email}</p>
                </div>
                <button
                  type="button"
                  disabled={busy === person.id}
                  onClick={() => void removeStaff(person.id, person.name)}
                  className="text-sm text-rose-300/90 hover:text-rose-200 disabled:opacity-40"
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
