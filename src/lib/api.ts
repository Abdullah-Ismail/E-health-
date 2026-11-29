import { NextResponse } from "next/server";
import type { ZodError, ZodSchema } from "zod";

/** 200 (or custom) success envelope: { success: true, data } */
export function ok<T>(data: T, init?: { status?: number; message?: string }) {
  return NextResponse.json(
    { success: true, data, ...(init?.message ? { message: init.message } : {}) },
    { status: init?.status ?? 200 }
  );
}

/** Error envelope: { success: false, error } */
export function fail(error: string, status = 400, fields?: Record<string, string>) {
  return NextResponse.json({ success: false, error, ...(fields ? { fields } : {}) }, { status });
}

export function zodFieldErrors(err: ZodError): Record<string, string> {
  const fields: Record<string, string> = {};
  err.errors.forEach((e) => {
    fields[e.path.join(".") || "_"] = e.message;
  });
  return fields;
}

/** Parse + validate a JSON body. Returns [data, null] or [null, errorResponse]. */
export async function parseBody<T>(req: Request, schema: ZodSchema<T>): Promise<[T, null] | [null, NextResponse]> {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return [null, fail("Invalid JSON body", 400)];
  }
  const result = schema.safeParse(raw);
  if (!result.success) {
    return [null, fail("Validation failed", 400, zodFieldErrors(result.error))];
  }
  return [result.data, null];
}
