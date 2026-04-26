import { NextResponse } from "next/server";
import { getSession } from "@/app/utils/auth";

const GAS_URL = process.env.GAS_LOGIN_API_URL || "";

export async function GET() {
  try {
    const session = await getSession();

    if (!session || (session.role !== "admin" && session.role !== "bgd")) {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }

    if (!GAS_URL) {
      return NextResponse.json({
        success: true,
        users: [
          { username: "admin", name: "Quản trị viên (Demo)", role: "admin" },
        ],
      });
    }

    const response = await fetch(GAS_URL, {
      method: "POST",
      body: JSON.stringify({
        action: "getUsers",
        requester: session.role,
      }),
    });

    const data = await response.json();
    return NextResponse.json(data);
  } catch (error) {
    return NextResponse.json({ message: "Server error" }, { status: 500 });
  }
}
