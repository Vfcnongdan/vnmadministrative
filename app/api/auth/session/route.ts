import { NextResponse } from "next/server";
import { getSessionWithReason } from "@/app/lib/auth";

export async function GET() {
  try {
    const { session, reason } = await getSessionWithReason();
    if (!session) {
      return NextResponse.json(
        {
          authenticated: false,
          ...(process.env.NODE_ENV !== "production" ? { debugReason: reason } : {}),
        },
        { status: 401 }
      );
    }
    return NextResponse.json({
      authenticated: true,
      user: {
        id: session.sub,
        username: session.username,
        name: session.fullName,
        fullName: session.fullName,
        role: session.role,
        mustChangePassword: Boolean(session.mustChangePassword),
      },
    });
  } catch {
    return NextResponse.json({ authenticated: false }, { status: 500 });
  }
}
