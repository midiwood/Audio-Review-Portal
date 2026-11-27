import { getSessionUser, hasLabelOrgPowers } from "@/lib/auth";
import {
  addStaffToLabel,
  ensureStaffInviteToken,
  findUserByEmail,
  findUserById,
  listInviteableStaff,
  listStaffForLabel,
  removeStaffFromLabel,
  toProfileDto,
} from "@/lib/data";
import { jsonError } from "@/lib/http";

export const runtime = "nodejs";

export async function GET() {
  const user = await getSessionUser();
  if (!user) return jsonError("Unauthorized", 401);
  if (!hasLabelOrgPowers(user)) return jsonError("Only label accounts manage staff", 403);

  ensureStaffInviteToken(user.userId);
  const profile = findUserById(user.userId);
  return Response.json({
    staff: listStaffForLabel(user.userId),
    inviteable: listInviteableStaff(user.userId),
    staffInviteToken: profile ? toProfileDto(profile).staffInviteToken : null,
  });
}

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user) return jsonError("Unauthorized", 401);
  if (!hasLabelOrgPowers(user)) return jsonError("Only label accounts manage staff", 403);

  const body = (await request.json().catch(() => null)) as { userId?: string; email?: string } | null;
  let userId = body?.userId?.trim() ?? "";
  const email = body?.email?.trim().toLowerCase() ?? "";

  if (!userId && email) {
    const target = findUserByEmail(email);
    if (!target) return jsonError("No account with that email. Send them the invite link to create one.", 404);
    userId = target.id;
  }
  if (!userId) return jsonError("Enter a name/email or pick someone to add", 400);

  const result = addStaffToLabel(user.userId, userId);
  if (!result.ok) return jsonError(result.error, 400);

  return Response.json({
    ok: true,
    staff: listStaffForLabel(user.userId),
    inviteable: listInviteableStaff(user.userId),
  });
}

export async function DELETE(request: Request) {
  const user = await getSessionUser();
  if (!user) return jsonError("Unauthorized", 401);
  if (!hasLabelOrgPowers(user)) return jsonError("Only label accounts manage staff", 403);

  const body = (await request.json().catch(() => null)) as { userId?: string } | null;
  const userId = body?.userId?.trim();
  if (!userId) return jsonError("Staff member is required");

  if (!removeStaffFromLabel(user.userId, userId)) {
    return jsonError("Staff member not found", 404);
  }

  return Response.json({
    ok: true,
    staff: listStaffForLabel(user.userId),
    inviteable: listInviteableStaff(user.userId),
  });
}
