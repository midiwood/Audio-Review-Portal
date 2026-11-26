import type { ReactNode } from "react";
import { requireSuperadminAdmin } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function SettingsLayout({ children }: { children: ReactNode }) {
  await requireSuperadminAdmin();
  return <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">{children}</div>;
}
