import { prisma } from "@/app/lib/prisma";
import { getActiveDatasetId, pickMonthValue, sumMonthlyArrays } from "@/app/lib/dataset";
import { bumpDatasetVersion } from "@/app/lib/redis";
import { recalculateDataset } from "@/app/lib/sam/recalculate";
import { writeAuditLog } from "@/app/lib/auth";

export interface McpToolDefinition {
  name: string;
  description: string;
  readOnly: boolean;
  inputSchema: {
    type: "object";
    properties: Record<string, unknown>;
    required?: string[];
  };
}

export const MCP_TOOLS: McpToolDefinition[] = [
  {
    name: "get_overview",
    description:
      "Lấy tổng quan toàn quốc (TONG_HOP): thông tin dataset đang active, tổng diện tích, sản lượng (Vol), giá trị SAM (Val), theo 12 tháng, theo nhóm cây trồng và nhóm sản phẩm, số đại lý C2 và người dùng.",
    readOnly: true,
    inputSchema: {
      type: "object",
      properties: {
        datasetId: { type: "string", description: "Tùy chọn: ID dataset (mặc định là dataset ACTIVE)." },
      },
    },
  },
  {
    name: "list_filters",
    description:
      "Liệt kê danh sách cây trồng (crops), nhóm sản phẩm (productGroups), sản phẩm (products), vùng thị trường (regions) và nhân viên bán hàng (salesPersons).",
    readOnly: true,
    inputSchema: {
      type: "object",
      properties: {},
    },
  },
  {
    name: "list_provinces",
    description:
      "Liệt kê 34 tỉnh/thành phố với số liệu SAM (diện tích, Vol, Val, Val/ha, số đại lý C2). Có thể lọc theo cropId, productGroup, productId, month (1-12), hoặc từ khóa search.",
    readOnly: true,
    inputSchema: {
      type: "object",
      properties: {
        cropId: { type: "string", description: "ID cây trồng để lọc." },
        productGroup: { type: "string", description: "Nhóm sản phẩm (vd: Trừ bệnh, Trừ sâu, Dinh dưỡng)." },
        productId: { type: "string", description: "ID sản phẩm để lọc." },
        month: { type: "number", description: "Tháng 1..12 (0 hoặc bỏ trống = cả năm)." },
        search: { type: "string", description: "Tìm theo tên hoặc mã tỉnh." },
      },
    },
  },
  {
    name: "get_province_detail",
    description:
      "Xem chi tiết 1 tỉnh/thành phố theo provinceCode hoặc tên tỉnh: tổng hợp 12 tháng, top cây trồng, top sản phẩm và danh sách toàn bộ xã/phường trong tỉnh.",
    readOnly: true,
    inputSchema: {
      type: "object",
      properties: {
        provinceCode: { type: "string", description: "Mã tỉnh (vd: '701' cho TP.HCM)." },
        provinceName: { type: "string", description: "Hoặc tìm theo tên tỉnh nếu chưa biết mã." },
        cropId: { type: "string", description: "Tùy chọn: lọc theo cây trồng." },
        month: { type: "number", description: "Tùy chọn: tháng 1..12 (0 = cả năm)." },
      },
    },
  },
  {
    name: "get_ward_detail",
    description:
      "Xem chi tiết 1 xã/phường theo wardCode (hoặc provinceCode + wardName): tổng hợp 12 tháng, diện tích đất trồng (LandArea) và phân tích quy trình theo từng cây trồng/sản phẩm.",
    readOnly: true,
    inputSchema: {
      type: "object",
      properties: {
        wardCode: { type: "string", description: "Mã xã/phường." },
        provinceCode: { type: "string", description: "Mã tỉnh (nếu tìm theo wardName)." },
        wardName: { type: "string", description: "Tên xã/phường để tìm (nếu chưa có wardCode)." },
        month: { type: "number", description: "Tùy chọn: tháng 1..12 (0 = cả năm)." },
      },
    },
  },
  {
    name: "search_agents",
    description:
      "Tìm kiếm và lọc danh sách đại lý C2 theo tỉnh, xã, vùng, NVBH hoặc từ khóa (tên, mã KH, SĐT, địa chỉ).",
    readOnly: true,
    inputSchema: {
      type: "object",
      properties: {
        provinceCode: { type: "string" },
        wardCode: { type: "string" },
        region: { type: "string" },
        salesPerson: { type: "string" },
        search: { type: "string", description: "Tìm theo tên, mã KH, SĐT, địa chỉ." },
        limit: { type: "number", description: "Số kết quả tối đa (mặc định 50, tối đa 200)." },
      },
    },
  },
  {
    name: "list_regimens",
    description:
      "Tra cứu quy trình sử dụng sản phẩm (QUY_TRINH): liều lượng, tỷ lệ mùa vụ, lag, giá và Vol/Val trên mỗi ha.",
    readOnly: true,
    inputSchema: {
      type: "object",
      properties: {
        cropLabel: { type: "string", description: "Tìm theo tên cây trồng trong quy trình." },
        productId: { type: "string" },
        productGroup: { type: "string" },
        region: { type: "string" },
        limit: { type: "number", description: "Mặc định 100, tối đa 300." },
      },
    },
  },
  {
    name: "list_land_areas",
    description:
      "Tra cứu dữ liệu diện tích đất trồng chi tiết (DIEN_TICH / LandArea) theo tỉnh, xã, cây trồng hoặc từ khóa.",
    readOnly: true,
    inputSchema: {
      type: "object",
      properties: {
        provinceCode: { type: "string" },
        wardCode: { type: "string" },
        cropId: { type: "string" },
        search: { type: "string", description: "Tìm theo tên tỉnh/xã nguồn hoặc xã cũ." },
        limit: { type: "number", description: "Mặc định 50, tối đa 200." },
      },
    },
  },
  {
    name: "list_parameters",
    description:
      "Xem cấu hình tham số SAM (CM_FACTOR, ND_PCT, TP_PCT, RAU_CAPHE_CFG), bảng giá sản phẩm (ProductPrice), hồ sơ mùa vụ (SeasonProfile) và danh sách các phiên bản Dataset.",
    readOnly: true,
    inputSchema: {
      type: "object",
      properties: {
        datasetId: { type: "string", description: "Tùy chọn: ID dataset (mặc định là dataset ACTIVE)." },
      },
    },
  },
  {
    name: "list_users_and_locations",
    description:
      "Xem danh sách người dùng hệ thống (không bao gồm mật khẩu), vai trò, trạng thái hoạt động và vị trí GPS mới nhất.",
    readOnly: true,
    inputSchema: {
      type: "object",
      properties: {
        role: { type: "string", description: "Lọc theo vai trò: ADMIN, BGD, KD, MAR, CT, BRANDING." },
        search: { type: "string", description: "Tìm theo username hoặc họ tên." },
      },
    },
  },
  {
    name: "list_audit_logs",
    description: "Xem nhật ký thao tác hệ thống (AuditLog) gần nhất.",
    readOnly: true,
    inputSchema: {
      type: "object",
      properties: {
        entity: { type: "string", description: "Lọc theo đối tượng (vd: User, Dataset, McpToken, Agent)." },
        username: { type: "string", description: "Lọc theo người thực hiện." },
        limit: { type: "number", description: "Mặc định 50, tối đa 100." },
      },
    },
  },
  {
    name: "upsert_agent",
    description:
      "[READ-WRITE] Tạo mới hoặc cập nhật thông tin đại lý C2 theo customerCode (chỉ chạy được với token có quyền read_write).",
    readOnly: false,
    inputSchema: {
      type: "object",
      required: ["customerCode", "name", "lat", "lng"],
      properties: {
        customerCode: { type: "string" },
        name: { type: "string" },
        phone: { type: "string" },
        address: { type: "string" },
        region: { type: "string" },
        salesPerson: { type: "string" },
        provinceCode: { type: "string" },
        wardCode: { type: "string" },
        lat: { type: "number" },
        lng: { type: "number" },
      },
    },
  },
  {
    name: "update_product_price",
    description:
      "[READ-WRITE] Cập nhật giá sản phẩm (activePrice hoặc priceFactor) trong dataset đang active (chỉ chạy được với token có quyền read_write).",
    readOnly: false,
    inputSchema: {
      type: "object",
      required: ["productId"],
      properties: {
        productId: { type: "string" },
        activePrice: { type: "number" },
        priceFactor: { type: "number" },
      },
    },
  },
  {
    name: "recalculate_dataset",
    description:
      "[READ-WRITE] Chạy tính lại toàn bộ công thức SAM cho dataset đang active và làm mới cache bản đồ (chỉ chạy được với token có quyền read_write).",
    readOnly: false,
    inputSchema: {
      type: "object",
      properties: {
        datasetId: { type: "string", description: "Tùy chọn: ID dataset (mặc định là dataset ACTIVE)." },
      },
    },
  },
];

async function requireDatasetId(inputDatasetId?: unknown): Promise<string> {
  if (typeof inputDatasetId === "string" && inputDatasetId.trim()) {
    return inputDatasetId.trim();
  }
  const activeId = await getActiveDatasetId();
  if (!activeId) throw new Error("Không có dataset ACTIVE trong hệ thống");
  return activeId;
}

function clampLimit(val: unknown, def: number, max: number): number {
  const n = typeof val === "number" ? val : Number(val);
  if (!Number.isFinite(n) || n <= 0) return def;
  return Math.min(Math.floor(n), max);
}

export async function executeMcpTool(
  toolName: string,
  args: Record<string, unknown>,
  ctx: { tokenId: string; tokenName: string; scope: string; actorUsername: string; actorUserId: string }
): Promise<unknown> {
  const def = MCP_TOOLS.find((t) => t.name === toolName);
  if (!def) {
    throw new Error(`Không tồn tại tool "${toolName}"`);
  }
  if (!def.readOnly && ctx.scope !== "read_write") {
    throw new Error(
      `FORBIDDEN: Token "${ctx.tokenName}" chỉ có quyền đọc (read). Cần token quyền read_write để gọi "${toolName}".`
    );
  }

  switch (toolName) {
    case "get_overview": {
      const datasetId = await requireDatasetId(args.datasetId);
      const [dataset, provStats, prodStats, agentCount, userCount] = await Promise.all([
        prisma.dataset.findUnique({ where: { id: datasetId } }),
        prisma.provinceCropStat.findMany({
          where: { datasetId },
          include: { crop: { select: { id: true, label: true, cropGroup: true, sortOrder: true } } },
        }),
        prisma.provinceCropProductStat.findMany({
          where: { datasetId },
          include: { product: { select: { productGroup: true } } },
        }),
        prisma.agent.count(),
        prisma.user.count(),
      ]);
      if (!dataset) throw new Error(`Dataset ${datasetId} không tồn tại`);

      let cropAreaHa = 0;
      let cultivatedHa = 0;
      let vol = 0;
      let val = 0;
      const volMArr: number[][] = [];
      const valMArr: number[][] = [];
      const byCropGroup = new Map<string, { cropAreaHa: number; cultivatedHa: number; vol: number; val: number }>();

      for (const r of provStats) {
        cropAreaHa += r.cropAreaHa;
        cultivatedHa += r.cultivatedHa;
        vol += r.vol;
        val += r.val;
        volMArr.push(r.volM);
        valMArr.push(r.valM);
        const cur = byCropGroup.get(r.cropGroup) ?? { cropAreaHa: 0, cultivatedHa: 0, vol: 0, val: 0 };
        cur.cropAreaHa += r.cropAreaHa;
        cur.cultivatedHa += r.cultivatedHa;
        cur.vol += r.vol;
        cur.val += r.val;
        byCropGroup.set(r.cropGroup, cur);
      }

      const byProductGroup = new Map<string, { vol: number; val: number }>();
      for (const p of prodStats) {
        const g = p.product.productGroup;
        const cur = byProductGroup.get(g) ?? { vol: 0, val: 0 };
        cur.vol += p.vol;
        cur.val += p.val;
        byProductGroup.set(g, cur);
      }

      return {
        dataset: {
          id: dataset.id,
          label: dataset.label,
          status: dataset.status,
          sourceFile: dataset.sourceFile,
          createdAt: dataset.createdAt,
        },
        totals: { cropAreaHa, cultivatedHa, vol, val, agentCount, userCount },
        monthly: {
          volM: sumMonthlyArrays(volMArr),
          valM: sumMonthlyArrays(valMArr),
        },
        cropGroups: Array.from(byCropGroup.entries()).map(([cropGroup, s]) => ({ cropGroup, ...s })),
        productGroups: Array.from(byProductGroup.entries()).map(([productGroup, s]) => ({
          productGroup,
          ...s,
        })),
      };
    }

    case "list_filters": {
      const [crops, products, regionRows, salesRows] = await Promise.all([
        prisma.crop.findMany({
          orderBy: [{ sortOrder: "asc" }, { label: "asc" }],
          select: { id: true, code: true, label: true, cropGroup: true, hasRegimen: true, isKtcb: true },
        }),
        prisma.product.findMany({
          orderBy: [{ productGroup: "asc" }, { name: "asc" }],
          select: { id: true, name: true, sku: true, productGroup: true, packaging: true, imageUrl: true },
        }),
        prisma.agent.findMany({
          where: { region: { not: null } },
          distinct: ["region"],
          select: { region: true },
        }),
        prisma.agent.findMany({
          where: { salesPerson: { not: null } },
          distinct: ["salesPerson"],
          select: { salesPerson: true },
        }),
      ]);
      const productGroups = Array.from(new Set(products.map((p) => p.productGroup))).sort();
      return {
        crops,
        productGroups,
        products,
        regions: regionRows.map((r) => r.region).filter(Boolean).sort(),
        salesPersons: salesRows.map((s) => s.salesPerson).filter(Boolean).sort(),
      };
    }

    case "list_provinces": {
      const datasetId = await requireDatasetId();
      const month = typeof args.month === "number" ? args.month : 0;
      const cropId = typeof args.cropId === "string" && args.cropId ? args.cropId : undefined;
      const productGroup =
        typeof args.productGroup === "string" && args.productGroup ? args.productGroup : undefined;
      const productId =
        typeof args.productId === "string" && args.productId ? args.productId : undefined;
      const search = typeof args.search === "string" ? args.search.trim().toLowerCase() : "";

      const [provinces, agentCounts] = await Promise.all([
        prisma.province.findMany({ orderBy: { name: "asc" } }),
        prisma.agent.groupBy({
          by: ["provinceCode"],
          where: { provinceCode: { not: null } },
          _count: { _all: true },
        }),
      ]);
      const agentCountMap = new Map(agentCounts.map((a) => [a.provinceCode!, a._count._all]));

      const statsMap = new Map<string, { cropAreaHa: number; cultivatedHa: number; vol: number; val: number }>();

      if (productId || productGroup) {
        const [areaRows, rows] = await Promise.all([
          prisma.provinceCropStat.findMany({
            where: { datasetId, ...(cropId ? { cropId } : {}) },
            select: { provinceCode: true, cropAreaHa: true, cultivatedHa: true },
          }),
          prisma.provinceCropProductStat.findMany({
            where: {
              datasetId,
              ...(cropId ? { cropId } : {}),
              ...(productId ? { productId } : {}),
              ...(productGroup ? { product: { productGroup } } : {}),
            },
            select: { provinceCode: true, vol: true, val: true, volM: true, valM: true },
          }),
        ]);
        for (const a of areaRows) {
          const cur = statsMap.get(a.provinceCode) ?? { cropAreaHa: 0, cultivatedHa: 0, vol: 0, val: 0 };
          cur.cropAreaHa += a.cropAreaHa;
          cur.cultivatedHa += a.cultivatedHa;
          statsMap.set(a.provinceCode, cur);
        }
        for (const r of rows) {
          const cur = statsMap.get(r.provinceCode) ?? { cropAreaHa: 0, cultivatedHa: 0, vol: 0, val: 0 };
          cur.vol += pickMonthValue(r.vol, r.volM, month);
          cur.val += pickMonthValue(r.val, r.valM, month);
          statsMap.set(r.provinceCode, cur);
        }
      } else {
        const rows = await prisma.provinceCropStat.findMany({
          where: { datasetId, ...(cropId ? { cropId } : {}) },
          select: { provinceCode: true, cropAreaHa: true, cultivatedHa: true, vol: true, val: true, volM: true, valM: true },
        });
        for (const r of rows) {
          const cur = statsMap.get(r.provinceCode) ?? { cropAreaHa: 0, cultivatedHa: 0, vol: 0, val: 0 };
          cur.cropAreaHa += r.cropAreaHa;
          cur.cultivatedHa += r.cultivatedHa;
          cur.vol += pickMonthValue(r.vol, r.volM, month);
          cur.val += pickMonthValue(r.val, r.valM, month);
          statsMap.set(r.provinceCode, cur);
        }
      }

      const items = provinces
        .filter((p) => !search || p.name.toLowerCase().includes(search) || p.code.includes(search))
        .map((p) => {
          const s = statsMap.get(p.code) ?? { cropAreaHa: 0, cultivatedHa: 0, vol: 0, val: 0 };
          return {
            code: p.code,
            name: p.name,
            cropAreaHa: s.cropAreaHa,
            cultivatedHa: s.cultivatedHa,
            vol: s.vol,
            val: s.val,
            valPerHaMillion: s.cropAreaHa > 0 ? s.val / s.cropAreaHa / 1_000_000 : 0,
            agentCount: agentCountMap.get(p.code) ?? 0,
          };
        })
        .sort((a, b) => b.val - a.val);

      return { count: items.length, provinces: items };
    }

    case "get_province_detail": {
      const datasetId = await requireDatasetId();
      const month = typeof args.month === "number" ? args.month : 0;
      const cropId = typeof args.cropId === "string" && args.cropId ? args.cropId : undefined;

      let province =
        typeof args.provinceCode === "string" && args.provinceCode
          ? await prisma.province.findUnique({ where: { code: args.provinceCode.trim() } })
          : null;

      if (!province && typeof args.provinceName === "string" && args.provinceName.trim()) {
        province = await prisma.province.findFirst({
          where: { name: { contains: args.provinceName.trim(), mode: "insensitive" } },
        });
      }
      if (!province) throw new Error("Không tìm thấy tỉnh/thành phố phù hợp");

      const [provCropRows, prodRows, wards, wardStats, agentCounts] = await Promise.all([
        prisma.provinceCropStat.findMany({
          where: { datasetId, provinceCode: province.code, ...(cropId ? { cropId } : {}) },
          include: { crop: { select: { id: true, label: true, cropGroup: true } } },
        }),
        prisma.provinceCropProductStat.findMany({
          where: { datasetId, provinceCode: province.code, ...(cropId ? { cropId } : {}) },
          include: { product: { select: { id: true, name: true, sku: true, productGroup: true, packaging: true } } },
        }),
        prisma.ward.findMany({ where: { provinceCode: province.code }, orderBy: { name: "asc" } }),
        prisma.wardCropStat.findMany({
          where: { datasetId, provinceCode: province.code, ...(cropId ? { cropId } : {}) },
          select: { wardCode: true, cropAreaHa: true, cultivatedHa: true, vol: true, val: true, volM: true, valM: true },
        }),
        prisma.agent.groupBy({
          by: ["wardCode"],
          where: { provinceCode: province.code, wardCode: { not: null } },
          _count: { _all: true },
        }),
      ]);

      const wardAgentMap = new Map(agentCounts.map((a) => [a.wardCode!, a._count._all]));
      const wardAgg = new Map<string, { cropAreaHa: number; cultivatedHa: number; vol: number; val: number }>();
      for (const w of wardStats) {
        if (!w.wardCode) continue;
        const cur = wardAgg.get(w.wardCode) ?? { cropAreaHa: 0, cultivatedHa: 0, vol: 0, val: 0 };
        cur.cropAreaHa += w.cropAreaHa;
        cur.cultivatedHa += w.cultivatedHa;
        cur.vol += pickMonthValue(w.vol, w.volM, month);
        cur.val += pickMonthValue(w.val, w.valM, month);
        wardAgg.set(w.wardCode, cur);
      }

      return {
        province: { code: province.code, name: province.name },
        crops: provCropRows
          .map((r) => ({
            cropId: r.crop.id,
            label: r.crop.label,
            cropGroup: r.crop.cropGroup,
            cropAreaHa: r.cropAreaHa,
            cultivatedHa: r.cultivatedHa,
            vol: pickMonthValue(r.vol, r.volM, month),
            val: pickMonthValue(r.val, r.valM, month),
          }))
          .sort((a, b) => b.val - a.val),
        products: prodRows
          .map((p) => ({
            productId: p.product.id,
            sku: p.product.sku,
            name: p.product.name,
            productGroup: p.product.productGroup,
            packaging: p.product.packaging,
            vol: pickMonthValue(p.vol, p.volM, month),
            val: pickMonthValue(p.val, p.valM, month),
          }))
          .sort((a, b) => b.val - a.val),
        wards: wards
          .map((w) => {
            const s = wardAgg.get(w.code) ?? { cropAreaHa: 0, cultivatedHa: 0, vol: 0, val: 0 };
            return {
              code: w.code,
              name: w.name,
              ...s,
              agentCount: wardAgentMap.get(w.code) ?? 0,
            };
          })
          .sort((a, b) => b.val - a.val),
      };
    }

    case "get_ward_detail": {
      const datasetId = await requireDatasetId();
      const month = typeof args.month === "number" ? args.month : 0;

      let ward =
        typeof args.wardCode === "string" && args.wardCode
          ? await prisma.ward.findUnique({
              where: { code: args.wardCode.trim() },
              include: { province: { select: { code: true, name: true } } },
            })
          : null;

      if (!ward && typeof args.wardName === "string" && args.wardName.trim()) {
        ward = await prisma.ward.findFirst({
          where: {
            name: { contains: args.wardName.trim(), mode: "insensitive" },
            ...(typeof args.provinceCode === "string" && args.provinceCode
              ? { provinceCode: args.provinceCode.trim() }
              : {}),
          },
          include: { province: { select: { code: true, name: true } } },
        });
      }
      if (!ward) throw new Error("Không tìm thấy xã/phường phù hợp");

      const [cropStats, landAreas, regimenBases, agentCount] = await Promise.all([
        prisma.wardCropStat.findMany({
          where: { datasetId, wardCode: ward.code },
          include: { crop: { select: { id: true, label: true, cropGroup: true } } },
        }),
        prisma.landArea.findMany({
          where: { datasetId, wardCode: ward.code },
          include: { crop: { select: { label: true } } },
          take: 100,
        }),
        prisma.wardRegimenBase.findMany({
          where: { datasetId, wardCode: ward.code },
          include: {
            crop: { select: { label: true } },
          },
        }),
        prisma.agent.count({ where: { wardCode: ward.code } }),
      ]);

      return {
        ward: {
          code: ward.code,
          name: ward.name,
          provinceCode: ward.province.code,
          provinceName: ward.province.name,
          agentCount,
        },
        crops: cropStats
          .map((c) => ({
            cropId: c.crop.id,
            label: c.crop.label,
            cropGroup: c.crop.cropGroup,
            cropAreaHa: c.cropAreaHa,
            cultivatedHa: c.cultivatedHa,
            vol: pickMonthValue(c.vol, c.volM, month),
            val: pickMonthValue(c.val, c.valM, month),
          }))
          .sort((a, b) => b.val - a.val),
        regimenBases: regimenBases
          .map((r) => ({
            crop: r.crop.label,
            regimenKey: r.regimenKey,
            tpBaseHa: r.tpBaseHa,
          }))
          .sort((a, b) => b.tpBaseHa - a.tpBaseHa),
        landAreasCount: landAreas.length,
        landAreas: landAreas.map((l) => ({
          id: l.id,
          crop: l.crop.label,
          srcWard: l.srcWard,
          oldWard: l.oldWard,
          cropAreaHa: l.cropAreaHa,
          cultivatedHa: l.cultivatedHa,
          vol: l.vol,
          val: l.val,
        })),
      };
    }

    case "search_agents": {
      const limit = clampLimit(args.limit, 50, 200);
      const search = typeof args.search === "string" ? args.search.trim() : "";
      const agents = await prisma.agent.findMany({
        where: {
          ...(typeof args.provinceCode === "string" && args.provinceCode
            ? { provinceCode: args.provinceCode }
            : {}),
          ...(typeof args.wardCode === "string" && args.wardCode ? { wardCode: args.wardCode } : {}),
          ...(typeof args.region === "string" && args.region ? { region: args.region } : {}),
          ...(typeof args.salesPerson === "string" && args.salesPerson
            ? { salesPerson: args.salesPerson }
            : {}),
          ...(search
            ? {
                OR: [
                  { name: { contains: search, mode: "insensitive" } },
                  { customerCode: { contains: search, mode: "insensitive" } },
                  { phone: { contains: search, mode: "insensitive" } },
                  { address: { contains: search, mode: "insensitive" } },
                ],
              }
            : {}),
        },
        include: {
          province: { select: { code: true, name: true } },
          ward: { select: { code: true, name: true } },
        },
        orderBy: { name: "asc" },
        take: limit,
      });

      return { count: agents.length, limit, agents };
    }

    case "list_regimens": {
      const datasetId = await requireDatasetId();
      const limit = clampLimit(args.limit, 100, 300);
      const items = await prisma.regimenItem.findMany({
        where: {
          datasetId,
          ...(typeof args.cropLabel === "string" && args.cropLabel
            ? { cropLabel: { contains: args.cropLabel.trim(), mode: "insensitive" } }
            : {}),
          ...(typeof args.productId === "string" && args.productId
            ? { productId: args.productId }
            : {}),
          ...(typeof args.productGroup === "string" && args.productGroup
            ? { productGroup: args.productGroup }
            : {}),
          ...(typeof args.region === "string" && args.region ? { region: args.region } : {}),
        },
        include: {
          product: { select: { name: true, sku: true, packaging: true, productGroup: true } },
        },
        orderBy: { rowOrder: "asc" },
        take: limit,
      });
      return { count: items.length, limit, regimens: items };
    }

    case "list_land_areas": {
      const datasetId = await requireDatasetId();
      const limit = clampLimit(args.limit, 50, 200);
      const search = typeof args.search === "string" ? args.search.trim() : "";
      const rows = await prisma.landArea.findMany({
        where: {
          datasetId,
          ...(typeof args.provinceCode === "string" && args.provinceCode
            ? { provinceCode: args.provinceCode }
            : {}),
          ...(typeof args.wardCode === "string" && args.wardCode ? { wardCode: args.wardCode } : {}),
          ...(typeof args.cropId === "string" && args.cropId ? { cropId: args.cropId } : {}),
          ...(search
            ? {
                OR: [
                  { srcWard: { contains: search, mode: "insensitive" } },
                  { srcProvince: { contains: search, mode: "insensitive" } },
                  { oldWard: { contains: search, mode: "insensitive" } },
                ],
              }
            : {}),
        },
        include: {
          crop: { select: { label: true, cropGroup: true } },
          province: { select: { name: true } },
          ward: { select: { name: true } },
        },
        orderBy: { val: "desc" },
        take: limit,
      });
      return { count: rows.length, limit, landAreas: rows };
    }

    case "list_parameters": {
      const datasetId = await requireDatasetId(args.datasetId);
      const [samParams, productPrices, seasonProfiles, datasets] = await Promise.all([
        prisma.samParam.findMany({ where: { datasetId }, orderBy: [{ category: "asc" }, { key: "asc" }] }),
        prisma.productPrice.findMany({
          where: { datasetId },
          include: { product: { select: { name: true, sku: true, productGroup: true, packaging: true } } },
        }),
        prisma.seasonProfile.findMany({ where: { datasetId }, orderBy: [{ kind: "asc" }, { key: "asc" }] }),
        prisma.dataset.findMany({ orderBy: { createdAt: "desc" }, take: 20 }),
      ]);
      return { datasetId, samParams, productPrices, seasonProfiles, datasets };
    }

    case "list_users_and_locations": {
      const search = typeof args.search === "string" ? args.search.trim() : "";
      const role = typeof args.role === "string" && args.role ? args.role.toUpperCase() : undefined;
      const users = await prisma.user.findMany({
        where: {
          ...(role ? { role: role as never } : {}),
          ...(search
            ? {
                OR: [
                  { username: { contains: search, mode: "insensitive" } },
                  { fullName: { contains: search, mode: "insensitive" } },
                ],
              }
            : {}),
        },
        select: {
          id: true,
          username: true,
          fullName: true,
          role: true,
          isActive: true,
          loginCount: true,
          zaloPhone: true,
          lastLoginAt: true,
          location: {
            select: { lat: true, lng: true, accuracy: true, clientTs: true, receivedAt: true },
          },
        },
        orderBy: { username: "asc" },
      });
      return { count: users.length, users };
    }

    case "list_audit_logs": {
      const limit = clampLimit(args.limit, 50, 100);
      const logs = await prisma.auditLog.findMany({
        where: {
          ...(typeof args.entity === "string" && args.entity ? { entity: args.entity } : {}),
          ...(typeof args.username === "string" && args.username ? { username: args.username } : {}),
        },
        orderBy: { createdAt: "desc" },
        take: limit,
      });
      return { count: logs.length, logs };
    }

    case "upsert_agent": {
      const customerCode = String(args.customerCode || "").trim();
      const name = String(args.name || "").trim();
      const lat = Number(args.lat);
      const lng = Number(args.lng);
      if (!customerCode || !name || !Number.isFinite(lat) || !Number.isFinite(lng)) {
        throw new Error("customerCode, name, lat, lng là bắt buộc");
      }

      const data = {
        customerCode,
        name,
        phone: typeof args.phone === "string" ? args.phone : undefined,
        address: typeof args.address === "string" ? args.address : undefined,
        region: typeof args.region === "string" ? args.region : undefined,
        salesPerson: typeof args.salesPerson === "string" ? args.salesPerson : undefined,
        provinceCode: typeof args.provinceCode === "string" ? args.provinceCode : undefined,
        wardCode: typeof args.wardCode === "string" ? args.wardCode : undefined,
        lat,
        lng,
      };

      const agent = await prisma.agent.upsert({
        where: { customerCode },
        create: data,
        update: data,
      });

      await writeAuditLog({
        userId: ctx.actorUserId,
        username: `mcp:${ctx.actorUsername}`,
        action: "MCP_AGENT_UPSERT",
        entity: "Agent",
        entityId: agent.id,
        after: { customerCode, name, tokenName: ctx.tokenName },
      });

      return { success: true, agent };
    }

    case "update_product_price": {
      const datasetId = await requireDatasetId();
      const productId = String(args.productId || "").trim();
      if (!productId) throw new Error("productId là bắt buộc");

      const existing = await prisma.productPrice.findUnique({
        where: { datasetId_productId: { datasetId, productId } },
      });
      if (!existing) throw new Error(`Không tìm thấy giá sản phẩm ${productId} trong dataset ${datasetId}`);

      const activePrice =
        typeof args.activePrice === "number" ? args.activePrice : existing.activePrice;
      const priceFactor =
        typeof args.priceFactor === "number"
          ? args.priceFactor
          : existing.basePrice > 0
            ? activePrice / existing.basePrice
            : existing.priceFactor;

      const updated = await prisma.productPrice.update({
        where: { id: existing.id },
        data: { activePrice, priceFactor },
      });

      await writeAuditLog({
        userId: ctx.actorUserId,
        username: `mcp:${ctx.actorUsername}`,
        action: "MCP_PRICE_UPDATE",
        entity: "ProductPrice",
        entityId: updated.id,
        before: { activePrice: existing.activePrice, priceFactor: existing.priceFactor },
        after: { activePrice: updated.activePrice, priceFactor: updated.priceFactor, tokenName: ctx.tokenName },
      });

      return { success: true, productPrice: updated };
    }

    case "recalculate_dataset": {
      const datasetId = await requireDatasetId(args.datasetId);
      const summary = await recalculateDataset(datasetId);
      await bumpDatasetVersion();
      await writeAuditLog({
        userId: ctx.actorUserId,
        username: `mcp:${ctx.actorUsername}`,
        action: "MCP_RECALCULATE_DATASET",
        entity: "Dataset",
        entityId: datasetId,
        after: { tokenName: ctx.tokenName, summary },
      });
      return { success: true, datasetId, summary };
    }

    default:
      throw new Error(`Unhandled tool: ${toolName}`);
  }
}
