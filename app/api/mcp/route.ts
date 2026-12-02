import { NextResponse } from "next/server";
import { prisma } from "@/app/lib/prisma";
import { sha256Hex } from "@/app/lib/auth";
import { executeMcpTool, MCP_TOOLS } from "@/app/lib/mcp/tools";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, x-api-key, Mcp-Session-Id",
};

function jsonRpcError(
  id: string | number | null,
  code: number,
  message: string,
  status = 200
) {
  return NextResponse.json(
    { jsonrpc: "2.0", id, error: { code, message } },
    { status, headers: CORS_HEADERS }
  );
}

async function authenticateMcpRequest(request: Request) {
  const authHeader = request.headers.get("authorization") || "";
  const apiKeyHeader = request.headers.get("x-api-key") || "";
  const rawToken = authHeader.startsWith("Bearer ")
    ? authHeader.slice(7).trim()
    : apiKeyHeader.trim();

  if (!rawToken) return null;

  const tokenHash = sha256Hex(rawToken);
  const record = await prisma.mcpToken.findUnique({
    where: { tokenHash },
    include: {
      createdBy: { select: { id: true, username: true, role: true, isActive: true } },
    },
  });

  if (!record || record.revokedAt) return null;
  if (record.expiresAt && record.expiresAt <= new Date()) return null;
  if (!record.createdBy.isActive || record.createdBy.role !== "ADMIN") return null;

  // Best-effort lastUsedAt update (throttled to >60s to avoid extra writes on burst calls)
  if (!record.lastUsedAt || Date.now() - record.lastUsedAt.getTime() > 60_000) {
    prisma.mcpToken
      .update({ where: { id: record.id }, data: { lastUsedAt: new Date() } })
      .catch(() => {});
  }

  return record;
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

export async function GET(request: Request) {
  const token = await authenticateMcpRequest(request);
  if (!token) {
    return NextResponse.json(
      { error: "Unauthorized. Provide Authorization: Bearer <vfc_mcp_token>." },
      { status: 401, headers: CORS_HEADERS }
    );
  }
  return NextResponse.json(
    {
      name: "vfc-crops-map-mcp",
      version: "1.0.0",
      transport: "streamable-http",
      scope: token.scope,
      toolsCount: MCP_TOOLS.length,
    },
    { headers: CORS_HEADERS }
  );
}

export async function POST(request: Request) {
  const token = await authenticateMcpRequest(request);
  if (!token) {
    return jsonRpcError(null, -32001, "Unauthorized: invalid, expired, or revoked MCP token", 401);
  }

  let body: {
    jsonrpc?: string;
    id?: string | number | null;
    method?: string;
    params?: Record<string, unknown>;
  };

  try {
    body = await request.json();
  } catch {
    return jsonRpcError(null, -32700, "Parse error: invalid JSON", 400);
  }

  const id = body.id ?? null;
  const method = body.method || "";

  // JSON-RPC notifications (no id)
  if (method === "notifications/initialized" || method === "notifications/cancelled") {
    return new NextResponse(null, { status: 202, headers: CORS_HEADERS });
  }

  if (method === "initialize") {
    return NextResponse.json(
      {
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion: "2024-11-05",
          capabilities: {
            tools: { listChanged: false },
          },
          serverInfo: {
            name: "vfc-crops-map-mcp",
            version: "1.0.0",
          },
          instructions:
            "VFC Crops Map MCP server. Use get_overview, list_provinces, get_province_detail, get_ward_detail, search_agents, list_regimens, list_land_areas, list_parameters, list_users_and_locations, and list_audit_logs to analyze Vietnam agricultural SAM data.",
        },
      },
      { headers: CORS_HEADERS }
    );
  }

  if (method === "ping") {
    return NextResponse.json({ jsonrpc: "2.0", id, result: {} }, { headers: CORS_HEADERS });
  }

  if (method === "tools/list") {
    const visibleTools =
      token.scope === "read_write" ? MCP_TOOLS : MCP_TOOLS.filter((t) => t.readOnly);

    return NextResponse.json(
      {
        jsonrpc: "2.0",
        id,
        result: {
          tools: visibleTools.map((t) => ({
            name: t.name,
            description: t.description,
            inputSchema: t.inputSchema,
          })),
        },
      },
      { headers: CORS_HEADERS }
    );
  }

  if (method === "tools/call") {
    const params = body.params || {};
    const toolName = typeof params.name === "string" ? params.name : "";
    const toolArgs =
      params.arguments && typeof params.arguments === "object"
        ? (params.arguments as Record<string, unknown>)
        : {};

    try {
      const data = await executeMcpTool(toolName, toolArgs, {
        tokenId: token.id,
        tokenName: token.name,
        scope: token.scope,
        actorUsername: token.createdBy.username,
        actorUserId: token.createdBy.id,
      });

      return NextResponse.json(
        {
          jsonrpc: "2.0",
          id,
          result: {
            content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
          },
        },
        { headers: CORS_HEADERS }
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return NextResponse.json(
        {
          jsonrpc: "2.0",
          id,
          result: {
            isError: true,
            content: [{ type: "text", text: msg }],
          },
        },
        { headers: CORS_HEADERS }
      );
    }
  }

  return jsonRpcError(id, -32601, `Method not found: ${method}`);
}
