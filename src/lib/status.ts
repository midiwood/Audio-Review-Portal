import type { VersionStatus } from "@/lib/types";

export const STATUS_LABELS: Record<VersionStatus, string> = {
  in_progress: "Draft",
  review_requested: "Review",
  changes_requested: "Changes",
  approved: "Approved",
  rejected: "Rejected",
};

export const STATUS_SHORT: Record<VersionStatus, string> = {
  in_progress: "Draft",
  review_requested: "Review",
  changes_requested: "Changes",
  approved: "Approved",
  rejected: "Rejected",
};

export function isVersionStatus(value: string): value is VersionStatus {
  return value in STATUS_LABELS;
}
