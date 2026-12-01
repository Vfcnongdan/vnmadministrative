import { NextResponse } from "next/server";
import { prisma } from "@/app/lib/prisma";
import { getCachedMapData } from "@/app/lib/dataset";

export async function GET() {
  try {
    const { data, version } = await getCachedMapData("filters", async (datasetId) => {
      const [dataset, crops, products, agentRegions, agentSales] = await Promise.all([
        prisma.dataset.findUnique({
          where: { id: datasetId },
          select: { id: true, label: true, updatedAt: true, totals: true },
        }),
        prisma.crop.findMany({
          orderBy: [{ sortOrder: "asc" }, { label: "asc" }],
        }),
        prisma.product.findMany({
          orderBy: [{ productGroup: "asc" }, { name: "asc" }],
          include: {
            prices: {
              where: { datasetId },
              select: { activePrice: true, basePrice: true, priceFactor: true },
            },
          },
        }),
        prisma.agent.findMany({
          where: { region: { not: null } },
          distinct: ["region"],
          select: { region: true },
          orderBy: { region: "asc" },
        }),
        prisma.agent.findMany({
          where: { salesPerson: { not: null } },
          distinct: ["salesPerson"],
          select: { salesPerson: true },
          orderBy: { salesPerson: "asc" },
        }),
      ]);

      const cropGroups = Array.from(new Set(crops.map((c) => c.cropGroup)));
      const productGroups = Array.from(new Set(products.map((p) => p.productGroup)));

      return {
        dataset,
        cropGroups,
        crops: crops.map((c) => ({
          id: c.id,
          code: c.code,
          label: c.label,
          cropGroup: c.cropGroup,
          isKtcb: c.isKtcb,
          hasRegimen: c.hasRegimen,
          sortOrder: c.sortOrder,
        })),
        productGroups,
        products: products.map((p) => ({
          id: p.id,
          name: p.name,
          productGroup: p.productGroup,
          packaging: p.packaging,
          imageUrl: p.imageUrl,
          price: p.prices[0]?.activePrice ?? 0,
        })),
        regions: agentRegions.map((r) => r.region!).filter(Boolean),
        salesPersons: agentSales.map((s) => s.salesPerson!).filter(Boolean),
      };
    });

    return NextResponse.json(data, {
      headers: { ETag: `"filters-${version}"` },
    });
  } catch (error) {
    if (error instanceof Error && error.message === "NO_ACTIVE_DATASET") {
      return NextResponse.json({ message: "Chưa có dataset nào được kích hoạt" }, { status: 404 });
    }
    console.error("[api/map/filters] Error:", error);
    return NextResponse.json({ message: "Server error" }, { status: 500 });
  }
}
