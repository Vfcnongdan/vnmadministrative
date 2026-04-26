import { NextRequest, NextResponse } from "next/server";
import { createToken } from "@/app/utils/auth";
import { cookies } from "next/headers";
import { redis } from "@/app/utils/redis";

// User should set this in .env.local
const GAS_URL = process.env.GAS_LOGIN_API_URL || "";

export async function POST(request: NextRequest) {
  try {
    const { username, password } = await request.json();

    if (!username || !password) {
      return NextResponse.json(
        { message: "Vui lòng nhập đầy đủ thông tin" },
        { status: 400 }
      );
    }

    // Call Google Apps Script API
    // If no GAS_URL is provided, we simulate or show an error
    if (!GAS_URL) {
      // For demonstration purposes, if it's "admin/admin", we let it through if no URL is set
      // (This should be removed in production)
      if (username === "admin" && password === "admin123") {
        const sessionId = crypto.randomUUID();
        await redis.set(`session:${username}`, sessionId);

        const token = await createToken({ username, sessionId });
        const cookieStore = await cookies();
        cookieStore.set("auth_token", token, {
          httpOnly: true,
          secure: process.env.NODE_ENV === "production",
          sameSite: "lax",
          maxAge: 60 * 60 * 24, // 24 hours
          path: "/",
        });
        return NextResponse.json({ success: true });
      }

      return NextResponse.json(
        { message: "Hệ thống chưa được cấu hình. Vui lòng thiết lập GAS_LOGIN_API_URL." },
        { status: 500 }
      );
    }

    const gasResponse = await fetch(GAS_URL, {
      method: "POST",
      body: JSON.stringify({
        action: "login",
        username,
        password,
      }),
    });

    const gasData = await gasResponse.json();

    if (gasData.success) {
      const sessionId = crypto.randomUUID();
      await redis.set(`session:${username}`, sessionId);

      const token = await createToken({ username, sessionId, ...gasData.user });
      const cookieStore = await cookies();
      cookieStore.set("auth_token", token, {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        maxAge: 60 * 60 * 24, // 24 hours
        path: "/",
      });

      return NextResponse.json({ success: true });
    } else {
      return NextResponse.json(
        { message: gasData.message || "Tên đăng nhập hoặc mật khẩu không chính xác" },
        { status: 401 }
      );
    }
  } catch (error) {
    return NextResponse.json(
      { message: "Máy chủ đang bận, vui lòng thử lại sau" },
      { status: 500 }
    );
  }
}
