// In-memory SSE hub: API routes push events to connected clients per user.
// NOTE: works for a single Node process (dev / one server). For multi-instance
// production deployments use Redis pub/sub or a hosted realtime service.

type SseClient = {
  id: string;
  userId: string;
  controller: ReadableStreamDefaultController<Uint8Array>;
};

const globalHub = globalThis as unknown as { __sseClients?: Map<string, SseClient> };
const clients: Map<string, SseClient> = globalHub.__sseClients ?? new Map();
globalHub.__sseClients = clients;

const encoder = new TextEncoder();

export function addSseClient(userId: string, controller: ReadableStreamDefaultController<Uint8Array>): string {
  const id = `${userId}:${Date.now()}:${Math.random().toString(36).slice(2)}`;
  clients.set(id, { id, userId, controller });
  return id;
}

export function removeSseClient(id: string) {
  clients.delete(id);
}

/** Push a named event to every open connection belonging to `userId`. */
export function publishToUser(userId: string, event: string, data: unknown) {
  const payload = encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  Array.from(clients.values()).forEach((client) => {
    if (client.userId !== userId) return;
    try {
      client.controller.enqueue(payload);
    } catch {
      clients.delete(client.id); // connection already closed
    }
  });
}
