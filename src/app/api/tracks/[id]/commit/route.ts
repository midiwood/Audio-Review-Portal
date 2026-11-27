import { getSessionUser, accessContextFor } from "@/lib/auth";
import { canManageTrackMedia, commitTrack, uncommitTrack } from "@/lib/data";
import { jsonError } from "@/lib/http";

export const runtime = "nodejs";

export async function POST(_request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await getSessionUser();
  if (!user) return jsonError("Unauthorized", 401);
  const ctx = accessContextFor(user);
  const { id } = await context.params;
  if (!canManageTrackMedia(user.userId, id, ctx)) {
    return jsonError("Only the track owner can commit this package", 403);
  }
  const result = commitTrack(id);
  if (!result.ok) return jsonError(result.error, 400);
  return Response.json({ ok: true, committedAt: result.committedAt });
}

export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await getSessionUser();
  if (!user) return jsonError("Unauthorized", 401);
  const ctx = accessContextFor(user);
  const { id } = await context.params;
  if (!canManageTrackMedia(user.userId, id, ctx)) {
    return jsonError("Only the track owner can uncommit this package", 403);
  }
  const result = uncommitTrack(id);
  if (!result.ok) return jsonError(result.error, 400);
  return Response.json({ ok: true });
}
