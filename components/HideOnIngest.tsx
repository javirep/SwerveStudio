"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

// The Ingest pages have their own Title / Series / Licensor tabs, so the tracker's tabs and Ingest button are hidden there.
export function HideOnIngest({ children }: { children: ReactNode }) {
  const path = usePathname();
  return path.startsWith("/titles-tracker/ingest") ? null : <>{children}</>;
}
