import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/app/lib/prisma";
import { getSession, isManagerRole } from "@/app/lib/auth";

const schema = z.object({
  trackedUserIds: z.array(z.string()),
});

export async function POST(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session || !isManagerRole(session.role)) {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json().catch(() => null);
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ message: "Invalid payload" }, { status: 400 });
    }

    await prisma.$transaction([
      prisma.trackingWatchlist.deleteMany({
        where: { adminUserId: session.sub },
      }),
      ...(parsed.data.trackedUserIds.length > 0
        ? [
            prisma.trackingWatchlist.createMany({
              data: parsed.data.trackedUserIds.map((trackedUserId) => ({
                adminUserId: session.sub,
                trackedUserId,
              })),
              skipDuplicates: true,
            }),
          ]
        : []),
    ]);

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("[watchlist POST] Error:", error);
    return NextResponse.json({ message: "Server error" }, { status: 500 });
  }
}
