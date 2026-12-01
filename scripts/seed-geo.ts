import fs from "fs";
import path from "path";
import { loadAndGuardEnv } from "./db-guard";
import { normalizeLocationName } from "../app/utils/location";

interface AdminWard {
  name: string;
  code: string;
  provinceCode: string;
  danSo?: number;
  dienTich?: number;
}

interface AdminProvince {
  name: string;
  code: string;
  wards: AdminWard[];
}

async function main() {
  loadAndGuardEnv(process.argv.slice(2));
  const { prisma } = await import("../app/lib/prisma");

  const geoPath = path.resolve(
    process.cwd(),
    "public/data/vietnam-administrative.json"
  );
  const raw = JSON.parse(fs.readFileSync(geoPath, "utf8")) as AdminProvince[];

  console.log(
    `[seed-geo] Loading ${raw.length} provinces from vietnam-administrative.json...`
  );

  let wardTotal = 0;
  for (const p of raw) {
    const pNorm = normalizeLocationName(p.name);
    await prisma.province.upsert({
      where: { code: p.code },
      create: {
        code: p.code,
        name: p.name,
        nameNorm: pNorm,
      },
      update: {
        name: p.name,
        nameNorm: pNorm,
      },
    });

    // Batch upsert wards for this province
    const existingWards = await prisma.ward.findMany({
      where: { provinceCode: p.code },
      select: { code: true },
    });
    const existingSet = new Set(existingWards.map((w) => w.code));

    const toCreate = p.wards
      .filter((w) => !existingSet.has(w.code))
      .map((w) => ({
        code: w.code,
        provinceCode: p.code,
        name: w.name,
        nameNorm: normalizeLocationName(w.name),
        population: typeof w.danSo === "number" ? Math.round(w.danSo) : null,
        areaKm2: typeof w.dienTich === "number" ? w.dienTich : null,
      }));

    if (toCreate.length > 0) {
      await prisma.ward.createMany({ data: toCreate, skipDuplicates: true });
    }
    wardTotal += p.wards.length;
  }

  const [pCount, wCount] = await Promise.all([
    prisma.province.count(),
    prisma.ward.count(),
  ]);
  console.log(
    `[seed-geo] Done! DB has ${pCount} provinces and ${wCount} wards (source: ${wardTotal}).`
  );
  await prisma.$disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
