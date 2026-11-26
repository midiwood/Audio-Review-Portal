import {
  canViewInviteCircle,
  getSessionUser,
  projectOwnerIdFor,
} from "@/lib/auth";
import { listInviteCircleForOwner } from "@/lib/data";
import { jsonError } from "@/lib/http";

export const runtime = "nodejs";

export async function GET() {
  const user = await getSessionUser();
  if (!user) return jsonError("Unauthorized", 401);
  if (!canViewInviteCircle(user)) return jsonError("Forbidden", 403);

  const ownerId = projectOwnerIdFor(user);
  return Response.json({ people: listInviteCircleForOwner(ownerId) });
}
