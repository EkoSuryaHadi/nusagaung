"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import { Lock } from "lucide-react";
import { useCanMutate } from "@/hooks/useCanMutate";
import { isMutatingPage } from "@/lib/roles";

/** Replaces create/edit pages with a read-only notice for VIEWER accounts. */
export default function ReadOnlyRouteGuard({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const allowed = useCanMutate();

  if (allowed || !isMutatingPage(pathname)) return <>{children}</>;

  return (
    <div className="mx-auto flex max-w-md flex-col items-center gap-3 py-24 text-center" role="alert">
      <Lock size={32} aria-hidden="true" />
      <h1 className="text-lg font-semibold">Akses hanya-baca</h1>
      <p className="text-sm opacity-70">
        Role Anda (VIEWER) hanya dapat melihat data. Hubungi administrator untuk mendapatkan
        akses membuat atau mengubah.
      </p>
      <Link href="/dashboard" className="btn btn-secondary">
        Kembali ke Dashboard
      </Link>
    </div>
  );
}
