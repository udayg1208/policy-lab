import { rows } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await rows("select 1 from policies limit 1");
    return Response.json({ status: "ok", database: "connected" });
  } catch (e) {
    console.error(e);
    return Response.json({ status: "error", database: "unavailable" }, { status: 503 });
  }
}
