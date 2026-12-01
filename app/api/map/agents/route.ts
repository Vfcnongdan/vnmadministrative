import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/app/lib/prisma";

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const provinceCode = searchParams.get("provinceCode") || undefined;
    const wardCode = searchParams.get("wardCode") || undefined;
    const region = searchParams.get("region") || undefined;
    const salesPerson = searchParams.get("salesPerson") || undefined;

    const agents = await prisma.agent.findMany({
      where: {
        ...(provinceCode ? { provinceCode } : {}),
        ...(wardCode ? { wardCode } : {}),
        ...(region ? { region } : {}),
        ...(salesPerson ? { salesPerson } : {}),
      },
      include: {
        province: { select: { name: true } },
        ward: { select: { name: true } },
      },
      orderBy: { name: "asc" },
    });

    return NextResponse.json({
      agents: agents.map((a) => ({
        id: a.id,
        customerCode: a.customerCode,
        name: a.name,
        phone: a.phone || "",
        address: a.address || "",
        region: a.region || "",
        salesPerson: a.salesPerson || "",
        lat: a.lat,
        lng: a.lng,
        provinceCode: a.provinceCode,
        wardCode: a.wardCode,
        province: a.province?.name || "",
        ward: a.ward?.name || "",
      })),
    });
  } catch (error) {
    console.error("[api/map/agents] Error:", error);
    return NextResponse.json({ message: "Server error" }, { status: 500 });
  }
}
