import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const memory = process.memoryUsage();

  return NextResponse.json({
    ok: true,
    node: process.version,
    platform: `${process.platform}/${process.arch}`,
    pid: process.pid,
    ppid: process.ppid,
    uptimeSeconds: Math.round(process.uptime()),
    startedAt: new Date(Date.now() - process.uptime() * 1000).toISOString(),
    memory: {
      rssMB: Math.round(memory.rss / 1024 / 1024),
      heapUsedMB: Math.round(memory.heapUsed / 1024 / 1024),
      heapTotalMB: Math.round(memory.heapTotal / 1024 / 1024),
      externalMB: Math.round(memory.external / 1024 / 1024),
    },
    cwd: process.cwd(),
    nodeEnv: process.env.NODE_ENV,
    port: process.env.PORT ?? null,
    hostname: process.env.HOSTNAME ?? null,
  });
}
