import { NextRequest } from "next/server";
import { requireSession } from "@/lib/auth/session";
import { handleApiError } from "@/lib/security/http";
import { getUserDepositSession } from "@/lib/bep20-gateway/sessions";
import { scanActiveBep20Sessions } from "@/lib/bep20-gateway/listener";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const authSession = await requireSession();
    const { id } = await context.params;

    // Verify ownership up front
    const initial = await getUserDepositSession(authSession.userId, id, false);
    const encoder = new TextEncoder();

    const stream = new ReadableStream({
      async start(controller) {
        let closed = false;
        const sendEvent = (event: string, data: unknown) => {
          if (closed) return;
          try {
            controller.enqueue(
              encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
            );
          } catch {
            closed = true;
          }
        };

        sendEvent("status", { session: initial });

        if (initial.status === "PAID" || initial.status === "EXPIRED") {
          closed = true;
          controller.close();
          return;
        }

        // Poll BSC & stream updates every 5 seconds (up to 45s per serverless connection; EventSource auto-reconnects)
        let ticks = 0;
        const maxTicks = 9;

        const interval = setInterval(async () => {
          if (closed || req.signal.aborted) {
            clearInterval(interval);
            if (!closed) {
              closed = true;
              try {
                controller.close();
              } catch {
                // ignore
              }
            }
            return;
          }

          ticks += 1;
          try {
            await scanActiveBep20Sessions(id);
            const latest = await getUserDepositSession(authSession.userId, id, false);
            sendEvent("status", { session: latest });

            if (
              latest.status === "PAID" ||
              latest.status === "EXPIRED" ||
              ticks >= maxTicks
            ) {
              clearInterval(interval);
              closed = true;
              controller.close();
            }
          } catch (err) {
            sendEvent("warning", {
              message: err instanceof Error ? err.message : "Temporary sync delay",
            });
          }
        }, 5_000);

        req.signal.addEventListener("abort", () => {
          clearInterval(interval);
          if (!closed) {
            closed = true;
            try {
              controller.close();
            } catch {
              // ignore
            }
          }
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
  } catch (err) {
    return handleApiError(err);
  }
}
