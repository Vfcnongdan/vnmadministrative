import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { AUTH_COOKIE_NAME, getSession, writeAuditLog } from "@/app/lib/auth";
import { redis } from "@/app/lib/redis";

export async function POST() {
  try {
    const session = await getSession();
    if (session) {
      await redis.del(`session:${session.sub}`);
      await writeAuditLog({
        userId: session.sub,
        username: session.username,
        action: "LOGOUT",
        entity: "User",
        entityId: session.sub,
      });
    }
    const cookieStore = await cookies();
    cookieStore.delete(AUTH_COOKIE_NAME);
    return NextResponse.json({ success: true });
  } catch {
    const cookieStore = await cookies();
    cookieStore.delete(AUTH_COOKIE_NAME);
    return NextResponse.json({ success: true });
  }
}
