import fs from "fs";
import path from "path";
import { loadAndGuardEnv } from "./db-guard";

async function main() {
  loadAndGuardEnv(process.argv.slice(2));
  const { prisma } = await import("../app/lib/prisma");
  const p = path.resolve(process.cwd(), "docs/snapshots/legacy-products.json");
  const raw = JSON.parse(
    fs.readFileSync(p, "utf8").replace(/^\uFEFF/, "")
  ) as Array<string[] | { value: string[] }>;
  const rows = raw.map((r) => (Array.isArray(r) ? r : r.value || []));
  let updated = 0;
  for (let i = 1; i < rows.length; i++) {
    const name = (rows[i][0] || "").trim();
    const imgDirect = (rows[i][2] || "").trim();
    const imgLegacy = (rows[i][1] || "").trim();
    const img =
      imgDirect && imgDirect !== "0"
        ? imgDirect
        : imgLegacy && imgLegacy !== "0"
          ? imgLegacy
          : "";
    if (!name || !img) continue;
    const res = await prisma.product.updateMany({
      where: { name: { equals: name, mode: "insensitive" } },
      data: { imageUrl: img },
    });
    updated += res.count;
  }
  console.log(`[backfill-product-images] Updated ${updated} products.`);
  await prisma.$disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
