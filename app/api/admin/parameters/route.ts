import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/app/lib/prisma";
import { getSession, isAdminRole, isManagerRole, writeAuditLog } from "@/app/lib/auth";
import { getActiveDatasetId } from "@/app/lib/dataset";

export async function GET(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session || !isManagerRole(session.role)) {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }
    const { searchParams } = new URL(request.url);
    const datasetId = searchParams.get("datasetId") || (await getActiveDatasetId());
    if (!datasetId) {
      return NextResponse.json({ params: [], products: [] });
    }

    const [params, products] = await Promise.all([
      prisma.samParam.findMany({
        where: { datasetId },
        orderBy: [{ category: "asc" }, { key: "asc" }],
      }),
      prisma.product.findMany({
        orderBy: [{ productGroup: "asc" }, { name: "asc" }],
        include: {
          prices: { where: { datasetId } },
        },
      }),
    ]);

    return NextResponse.json({
      datasetId,
      params,
      products: products.map((p) => ({
        id: p.id,
        name: p.name,
        sku: p.sku,
        productGroup: p.productGroup,
        packaging: p.packaging,
        imageUrl: p.imageUrl,
        priceId: p.prices[0]?.id ?? null,
        basePrice: p.prices[0]?.basePrice ?? 0,
        activePrice: p.prices[0]?.activePrice ?? 0,
        priceFactor: p.prices[0]?.priceFactor ?? 1,
      })),
    });
  } catch (error) {
    console.error("[admin/parameters GET] Error:", error);
    return NextResponse.json({ message: "Server error" }, { status: 500 });
  }
}

const patchSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("param"),
    id: z.string(),
    value: z.number(),
  }),
  z.object({
    type: z.literal("product"),
    id: z.string(),
    datasetId: z.string(),
    imageUrl: z.string().nullable().optional(),
    packaging: z.string().nullable().optional(),
    activePrice: z.number().min(0).optional(),
    priceFactor: z.number().min(0).optional(),
  }),
]);

export async function PATCH(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session || !isAdminRole(session.role)) {
      return NextResponse.json({ message: "Forbidden" }, { status: 403 });
    }

    const body = await request.json().catch(() => null);
    const parsed = patchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ message: "Dữ liệu không hợp lệ" }, { status: 400 });
    }

    if (parsed.data.type === "param") {
      const before = await prisma.samParam.findUnique({ where: { id: parsed.data.id } });
      if (!before) return NextResponse.json({ message: "Not found" }, { status: 404 });
      const after = await prisma.samParam.update({
        where: { id: parsed.data.id },
        data: { value: parsed.data.value },
      });
      await writeAuditLog({
        userId: session.sub,
        username: session.username,
        action: "UPDATE_PARAM",
        entity: "SamParam",
        entityId: after.id,
        before: { key: before.key, value: before.value },
        after: { key: after.key, value: after.value },
      });
      return NextResponse.json({ success: true, param: after });
    }

    // Product + ProductPrice update
    const { id, datasetId, imageUrl, packaging, activePrice, priceFactor } = parsed.data;
    const beforeProd = await prisma.product.findUnique({ where: { id } });
    if (!beforeProd) return NextResponse.json({ message: "Product not found" }, { status: 404 });

    if (imageUrl !== undefined || packaging !== undefined) {
      await prisma.product.update({
        where: { id },
        data: {
          ...(imageUrl !== undefined ? { imageUrl } : {}),
          ...(packaging !== undefined ? { packaging } : {}),
        },
      });
    }

    if (activePrice !== undefined || priceFactor !== undefined) {
      const existingPrice = await prisma.productPrice.findUnique({
        where: { datasetId_productId: { datasetId, productId: id } },
      });
      const basePrice = existingPrice?.basePrice ?? activePrice ?? 0;
      const nextActive = activePrice ?? existingPrice?.activePrice ?? basePrice;
      const nextFactor =
        priceFactor !== undefined
          ? priceFactor
          : basePrice > 0
            ? nextActive / basePrice
            : 1;

      await prisma.productPrice.upsert({
        where: { datasetId_productId: { datasetId, productId: id } },
        create: {
          datasetId,
          productId: id,
          basePrice,
          activePrice: nextActive,
          priceFactor: nextFactor,
        },
        update: {
          activePrice: nextActive,
          priceFactor: nextFactor,
        },
      });
    }

    await writeAuditLog({
      userId: session.sub,
      username: session.username,
      action: "UPDATE_PRODUCT",
      entity: "Product",
      entityId: id,
      after: { imageUrl, packaging, activePrice, priceFactor, datasetId },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("[admin/parameters PATCH] Error:", error);
    return NextResponse.json({ message: "Server error" }, { status: 500 });
  }
}
