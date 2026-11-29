import { NextRequest } from "next/server";
import { getSession } from "@/lib/auth";
import { addSseClient, removeSseClient } from "@/lib/sse";
import { fail } from "@/lib/api";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const session = await getSession();
  if (!session) return fail("Unauthorized", 401);

  const encoder = new TextEncoder();
  const userId = session.user.id;

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const clientId = addSseClient(userId, controller);
      controller.enqueue(encoder.encode(`event: connected\ndata: {"ok":true}\n\n`));

      // Keep the connection alive through proxies
      const ping = setInterval(() => {
        try {
          controller.enqueue(encoder.encode(`: ping\n\n`));
        } catch {
          clearInterval(ping);
          removeSseClient(clientId);
        }
      }, 25_000);

      req.signal.addEventListener("abort", () => {
        clearInterval(ping);
        removeSseClient(clientId);
        try { controller.close(); } catch { /* already closed */ }
      });
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
