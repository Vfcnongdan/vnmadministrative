import fs from "fs";
import path from "path";
import ExcelJS from "exceljs";
import type { UserRole } from "@prisma/client";
import { loadAndGuardEnv } from "./db-guard";

function mapLegacyRole(raw: string): UserRole {
  const norm = (raw || "").trim().toLowerCase();
  if (norm === "admin" || norm === "developer") return "ADMIN";
  if (norm === "bgd" || norm === "bangiamdoc") return "BGD";
  if (norm === "kd") return "KD";
  if (norm === "mar") return "MAR";
  if (norm === "ct") return "CT";
  if (norm === "branding") return "BRANDING";
  return "KD";
}

function parsePosition(raw: string): { lat: number; lng: number; clientTs: Date } | null {
  if (!raw || !raw.trim()) return null;
  const parts = raw.split("|").map((s) => s.trim());
  const coords = parts[0]?.split(",").map((s) => parseFloat(s.trim()));
  if (!coords || coords.length < 2 || isNaN(coords[0]) || isNaN(coords[1])) {
    return null;
  }
  const ts = parts[1] ? new Date(parts[1]) : new Date();
  return {
    lat: coords[0],
    lng: coords[1],
    clientTs: isNaN(ts.getTime()) ? new Date() : ts,
  };
}

async function readUserRows(filePath: string): Promise<string[][]> {
  if (filePath.endsWith(".json")) {
    const parsed = JSON.parse(
      fs.readFileSync(filePath, "utf8").replace(/^\uFEFF/, "")
    ) as Array<string[] | { value: string[] }>;
    return parsed.map((r) => (Array.isArray(r) ? r : r.value || []));
  }
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(filePath);
  const ws = wb.getWorksheet("Users") || wb.worksheets[0];
  const rows: string[][] = [];
  ws.eachRow((row) => {
    const vals: string[] = [];
    for (let c = 1; c <= 8; c++) {
      const v = row.getCell(c).value;
      vals.push(v === null || v === undefined ? "" : String(v));
    }
    rows.push(vals);
  });
  return rows;
}

async function main() {
  const args = process.argv.slice(2);
  loadAndGuardEnv(args);
  const { prisma } = await import("../app/lib/prisma");

  const fileIdx = args.indexOf("--file");
  const filePath =
    fileIdx !== -1 && args[fileIdx + 1]
      ? path.resolve(args[fileIdx + 1])
      : path.resolve("C:/projects/vfc/_private/users-snapshot.json");

  if (!fs.existsSync(filePath)) {
    throw new Error(`[import-users] Source file not found: ${filePath}`);
  }

  const rows = await readUserRows(filePath);
  if (rows.length < 2) {
    throw new Error("[import-users] No user rows found");
  }

  const dataRows = rows.slice(1).filter((r) => (r[0] || "").trim().length > 0);
  // Count shared password hashes
  const hashCounts = new Map<string, number>();
  for (const r of dataRows) {
    const h = (r[1] || "").trim().toLowerCase();
    if (h) hashCounts.set(h, (hashCounts.get(h) || 0) + 1);
  }

  let created = 0;
  let updated = 0;
  let locationsImported = 0;
  let sharedPwdUsers = 0;
  const missingName: string[] = [];
  const lowerSeen = new Set<string>();

  for (const r of dataRows) {
    const username = (r[0] || "").trim();
    const usernameLower = username.toLowerCase();
    if (lowerSeen.has(usernameLower)) {
      console.warn(`[import-users] Duplicate case-insensitive username skipped: ${username}`);
      continue;
    }
    lowerSeen.add(usernameLower);

    const passwordHash = (r[1] || "").trim().toLowerCase();
    const legacyRole = (r[2] || "").trim();
    const role = mapLegacyRole(legacyRole);
    const fullName = (r[3] || "").trim();
    if (!fullName) missingName.push(username);

    const statusRaw = (r[4] || "").trim().toLowerCase();
    const isActive = statusRaw === "active";
    const latestPosRaw = (r[5] || "").trim();
    const loginCount = parseInt((r[6] || "0").trim(), 10) || 0;
    const zaloPhone = (r[7] || "").trim() || null;

    const isSharedHash = (hashCounts.get(passwordHash) || 0) > 1;
    if (isSharedHash) sharedPwdUsers++;

    const existing = await prisma.user.findUnique({
      where: { usernameLower },
    });

    let userId: string;
    if (!existing) {
      const u = await prisma.user.create({
        data: {
          username,
          usernameLower,
          fullName: fullName || username,
          role,
          legacyRole,
          passwordHash,
          passwordAlgo: "sha256",
          mustChangePassword: isSharedHash,
          isActive,
          loginCount,
          zaloPhone,
        },
      });
      userId = u.id;
      created++;
    } else {
      // Do not overwrite bcrypt password if already upgraded
      await prisma.user.update({
        where: { id: existing.id },
        data: {
          fullName: fullName || existing.fullName,
          role,
          legacyRole,
          isActive,
          loginCount: Math.max(existing.loginCount, loginCount),
          zaloPhone: zaloPhone ?? existing.zaloPhone,
        },
      });
      userId = existing.id;
      updated++;
    }

    const pos = parsePosition(latestPosRaw);
    if (pos) {
      await prisma.userLocation.upsert({
        where: { userId },
        create: {
          userId,
          lat: pos.lat,
          lng: pos.lng,
          clientTs: pos.clientTs,
        },
        update: {
          lat: pos.lat,
          lng: pos.lng,
          clientTs: pos.clientTs,
        },
      });
      locationsImported++;
    }
  }

  console.log(
    `[import-users] Done! Created=${created}, Updated=${updated}, Locations=${locationsImported}, SharedPwdFlagged=${sharedPwdUsers}, MissingName=${missingName.length}`
  );
  await prisma.$disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
