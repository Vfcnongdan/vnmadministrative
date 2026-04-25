import { NextResponse } from "next/server";
import { getSession } from "@/app/utils/auth";

const GAS_URL = process.env.GAS_LOGIN_API_URL || "";

export async function GET(request: Request) {
  try {
    const session = await getSession();
    if (!session || (session.role !== "admin" && session.role !== "bgd")) {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const usernames = searchParams.get("usernames")?.split(",") || [];

    if (!GAS_URL) {
      return NextResponse.json({ message: "GAS API URL not configured" }, { status: 500 });
    }

    const response = await fetch(GAS_URL, {
      method: "POST",
      body: JSON.stringify({
        action: "getLatestPositions",
        targetUsernames: usernames
      }),
    });

    const data = await response.json();
    return NextResponse.json(data);
  } catch (error) {
    return NextResponse.json({ message: "Server error" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }

    // Role check: No tracking for admin and bgd
    if (session.role === "admin" || session.role === "bgd") {
      return NextResponse.json({ message: "Tracking not allowed for this role" }, { status: 403 });
    }

    const { lat, lng, timestamp } = await request.json();

    if (!GAS_URL) {
      return NextResponse.json({ message: "GAS API URL not configured" }, { status: 500 });
    }

    const response = await fetch(GAS_URL, {
      method: "POST",
      body: JSON.stringify({
        action: "setLatestPosition",
        username: session.username,
        lat,
        long: lng,
        timestamp
      }),
    });

    const data = await response.json();
    return NextResponse.json(data);
  } catch (error) {
    return NextResponse.json({ message: "Server error" }, { status: 500 });
  }
}
