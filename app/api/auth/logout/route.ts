import { NextResponse } from "next/server";
import { destroySession } from "@/lib/auth";
import { redirect } from "next/navigation";

export async function GET() {
  await destroySession();
  redirect("/login");
}

export async function POST() {
  await destroySession();
  return NextResponse.json({ success: true });
}
