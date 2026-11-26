import { getSessionUser, isSuperadmin, setWorkspaceMode, type WorkspaceMode } from "@/lib/auth";
import { ensureStaffInviteToken } from "@/lib/data";
import { jsonError } from "@/lib/http";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user) return jsonError("Unauthorized", 401);
  if (!isSuperadmin(user)) return jsonError("Forbidden", 403);

  const body = (await request.json().catch(() => null)) as { mode?: string } | null;
  const mode = body?.mode;
  if (mode !== "admin" && mode !== "label") {
    return jsonError("mode must be admin or label");
  }

  const ok = await setWorkspaceMode(mode as WorkspaceMode);
  if (!ok) return jsonError("Could not update workspace mode", 500);

  if (mode === "label") {
    ensureStaffInviteToken(user.userId);
  }

  const redirectTo = mode === "admin" ? "/settings/users" : "/projects";
  return Response.json({ ok: true, mode, redirectTo });
}
