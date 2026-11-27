import { createReadStream } from "node:fs";
import { Readable } from "node:stream";
import { ZipArchive } from "archiver";
import { getSessionUser, accessContextFor } from "@/lib/auth";
import { contentDisposition, downloadFilename } from "@/lib/audio-format";
import {
  accountHasLabelPrivileges,
  canAccessDeliveries,
  findUserById,
  getApprovedVersionForTrack,
  getTrackAccess,
  labelDisplayName,
  listDeliveriesForTrack,
} from "@/lib/data";
import { jsonError } from "@/lib/http";
import { storedFilePath } from "@/lib/paths";
import { openStoredFileStream } from "@/lib/stored-file-stream";
import { isSpacesConfigured, spacesObjectExists } from "@/lib/spaces";

export const runtime = "nodejs";

function safeZipSegment(value: string) {
  return value.replace(/[/\\?%*:|"<>]/g, "-").replace(/\s+/g, " ").trim() || "Track";
}

function trackComposerLabel(track: { composerId: string | null; title: string }, project: { ownerId: string }) {
  const isStudioTrack = !track.composerId || track.composerId === project.ownerId;
  const userId = track.composerId ?? project.ownerId;
  const user = findUserById(userId);
  if (!user) return isStudioTrack ? "Studio" : "Composer";
  if (isStudioTrack && accountHasLabelPrivileges(user)) return labelDisplayName(user);
  return user.name?.trim() || user.email.split("@")[0] || (isStudioTrack ? "Studio" : "Composer");
}

function zipEntryName(
  rootFolder: string,
  kind: string,
  originalFilename: string,
  used: Set<string>,
) {
  const folder = kind === "final" ? "Finals" : "Stems";
  const base = downloadFilename(originalFilename);
  let name = `${rootFolder}/${folder}/${base}`;
  let n = 2;
  while (used.has(name.toLowerCase())) {
    const dot = base.lastIndexOf(".");
    const stem = dot > 0 ? base.slice(0, dot) : base;
    const ext = dot > 0 ? base.slice(dot) : "";
    name = `${rootFolder}/${folder}/${stem}-${n}${ext}`;
    n += 1;
  }
  used.add(name.toLowerCase());
  return name;
}

async function appendStored(
  archive: ZipArchive,
  storedFilename: string,
  name: string,
  spaces: boolean,
) {
  if (spaces && (await spacesObjectExists(storedFilename))) {
    archive.append(await openStoredFileStream(storedFilename), { name, store: true });
  } else {
    archive.append(createReadStream(storedFilePath(storedFilename)), { name, store: true });
  }
}

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await getSessionUser();
  if (!user) return jsonError("Unauthorized", 401);
  const ctx = accessContextFor(user);
  const { id } = await context.params;
  const access = getTrackAccess(id);
  const allowed = access ? canAccessDeliveries(user.userId, id, ctx) : null;
  if (!access || !allowed) return jsonError("Not found", 404);

  const approved = getApprovedVersionForTrack(id);
  const rows = listDeliveriesForTrack(id);
  const stems = rows.filter((row) => row.kind === "stem");
  const legacyFinals = rows.filter((row) => row.kind === "final");
  if (!approved && rows.length === 0) return jsonError("No package files to download", 404);

  const composerName = trackComposerLabel(access.track, access.project);
  const trackTitle = access.track.title.trim() || "Track";
  const rootFolder = safeZipSegment(`${composerName} - ${trackTitle}`);
  const zipFilename = `${rootFolder}-package.zip`;

  const spaces = isSpacesConfigured();

  const archive = new ZipArchive({ store: true, zlib: { level: 0 } });
  archive.on("error", (err) => {
    console.error("Zip download failed", err);
  });

  const used = new Set<string>();

  // Approved mix is the final — no separate final upload required.
  if (approved) {
    const name = zipEntryName(rootFolder, "final", approved.originalFilename, used);
    await appendStored(archive, approved.storedFilename, name, spaces);
  }
  for (const row of legacyFinals) {
    const name = zipEntryName(rootFolder, "final", row.originalFilename, used);
    await appendStored(archive, row.storedFilename, name, spaces);
  }
  for (const row of stems) {
    const name = zipEntryName(rootFolder, "stem", row.originalFilename, used);
    await appendStored(archive, row.storedFilename, name, spaces);
  }

  void archive.finalize();
  return new Response(Readable.toWeb(archive) as ReadableStream, {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": contentDisposition(zipFilename),
      "Cache-Control": "no-store",
    },
  });
}
