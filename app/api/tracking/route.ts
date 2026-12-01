import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/app/lib/prisma";
import { redis } from "@/app/lib/redis";
import { getSession, isManagerRole } from "@/app/lib/auth";

const postSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  accuracy: z.number().min(0).optional(),
  timestamp: z.string().optional(),
});

export async function GET(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session || !isManagerRole(session.role)) {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const userIdsParam = searchParams.get("userIds");
    const usernamesParam = searchParams.get("usernames");

    let targetUserIds: string[] | null = null;
    if (userIdsParam) {
      targetUserIds = userIdsParam.split(",").map((s) => s.trim()).filter(Boolean);
    } else if (usernamesParam) {
      const names = usernamesParam
        .split(",")
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean);
      const matched = await prisma.user.findMany({
        where: { usernameLower: { in: names } },
        select: { id: true },
      });
      targetUserIds = matched.map((u) => u.id);
    } else {
      // Default: admin's watchlist from DB
      const wl = await prisma.trackingWatchlist.findMany({
        where: { adminUserId: session.sub },
        select: { trackedUserId: true },
      });
      targetUserIds = wl.map((w) => w.trackedUserId);
    }

    const locations = await prisma.userLocation.findMany({
      where:
        targetUserIds && targetUserIds.length > 0
          ? { userId: { in: targetUserIds } }
          : undefined,
      include: {
        user: {
          select: {
            id: true,
            username: true,
            fullName: true,
            role: true,
          },
        },
      },
    });

    return NextResponse.json({
      success: true,
      users: locations.map((loc) => ({
        userId: loc.userId,
        username: loc.user.username,
        name: loc.user.fullName || loc.user.username,
        role: loc.user.role,
        lat: loc.lat,
        lng: loc.lng,
        accuracy: loc.accuracy,
        lastUpdate: loc.clientTs.toISOString(),
        receivedAt: loc.receivedAt.toISOString(),
      })),
    });
  } catch (error) {
    console.error("[tracking GET] Error:", error);
    return NextResponse.json({ message: "Server error" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }

    // No tracking for ADMIN and BGD
    if (isManagerRole(session.role)) {
      return NextResponse.json(
        { message: "Tracking not allowed for this role" },
        { status: 403 }
      );
    }

    // Rate limit: max 1 update / minute per user
    const rlKey = `gps_rl:${session.sub}`;
    const recent = await redis.get<string>(rlKey);
    if (recent) {
      return NextResponse.json({ success: true, throttled: true });
    }

    const body = await request.json().catch(() => null);
    const parsed = postSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ message: "Invalid coordinates" }, { status: 400 });
    }

    const clientTs = parsed.data.timestamp
      ? new Date(parsed.data.timestamp)
      : new Date();
    const safeTs = isNaN(clientTs.getTime()) ? new Date() : clientTs;

    await prisma.userLocation.upsert({
      where: { userId: session.sub },
      create: {
        userId: session.sub,
        lat: parsed.data.lat,
        lng: parsed.data.lng,
        accuracy: parsed.data.accuracy ?? null,
        clientTs: safeTs,
        receivedAt: new Date(),
      },
      update: {
        lat: parsed.data.lat,
        lng: parsed.data.lng,
        accuracy: parsed.data.accuracy ?? null,
        clientTs: safeTs,
        receivedAt: new Date(),
      },
    });

    await redis.set(rlKey, "1", { ex: 60 });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("[tracking POST] Error:", error);
    return NextResponse.json({ message: "Server error" }, { status: 500 });
  }
}
