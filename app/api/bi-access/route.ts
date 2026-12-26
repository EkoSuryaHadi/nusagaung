import { NextResponse } from "next/server";
import { logAudit } from "@/lib/audit";
import { getSession } from "@/lib/auth";
import { disableBiAccess, enableBiAccess, getBiAccess } from "@/lib/bi-access";

const PUBLIC_HOST = process.env.BI_PUBLIC_HOST || "";
const PUBLIC_PORT = Number(process.env.BI_PUBLIC_PORT || process.env.POSTGRES_PORT || 5433);

async function adminOnly() {
  const session = await getSession();
  if (!session) return { denied: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  if ((session.role || "").toUpperCase() !== "ADMIN" || !session.tenantId) {
    return { denied: NextResponse.json({ error: "Hanya Administrator yang dapat mengatur akses data." }, { status: 403 }) };
  }
  return { userId: session.userId, tenantId: session.tenantId };
}

const failure = (err: unknown) => {
  console.error("[BI]", (err as { code?: string }).code ?? "", err instanceof Error ? err.message : err);
  const denied = (err as { code?: string }).code === "42501";
  return NextResponse.json(
    {
      error: denied
        ? "User database aplikasi tidak boleh membuat login baru. Beri hak CREATEROLE, lalu coba lagi."
        : "Akses BI gagal diatur. Coba lagi sebentar lagi.",
    },
    { status: 500 }
  );
};

export async function GET() {
  const who = await adminOnly();
  if (who.denied) return who.denied;
  try {
    return NextResponse.json({ ...(await getBiAccess(who.tenantId)), host: PUBLIC_HOST, port: PUBLIC_PORT });
  } catch (err) {
    return failure(err);
  }
}

/** Turns access on, or replaces the password when it is on already. */
export async function POST() {
  const who = await adminOnly();
  if (who.denied) return who.denied;
  try {
    const access = await enableBiAccess(who.tenantId);
    logAudit({ ...who, action: "BI_ACCESS_ENABLED", resource: "BiAccess", details: { user: access.user } });
    return NextResponse.json({ ...access, host: PUBLIC_HOST, port: PUBLIC_PORT }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return failure(err);
  }
}

export async function DELETE() {
  const who = await adminOnly();
  if (who.denied) return who.denied;
  try {
    await disableBiAccess(who.tenantId);
    logAudit({ ...who, action: "BI_ACCESS_DISABLED", resource: "BiAccess" });
    return NextResponse.json({ success: true });
  } catch (err) {
    return failure(err);
  }
}
