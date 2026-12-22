import { z } from "zod";
import { describeIssues } from "@/lib/engine/schema";

/** An error whose message is safe and useful to show to a person or an MCP client. */
export class ServiceError extends Error {
  constructor(public code: "not_found" | "invalid" | "conflict", message: string) {
    super(message);
    this.name = "ServiceError";
  }
}

export function parse<S extends z.ZodType>(schema: S, value: unknown): z.output<S> {
  const r = schema.safeParse(value);
  if (!r.success) throw new ServiceError("invalid", describeIssues(r.error).join("\n"));
  return r.data;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v: string) => UUID.test(v);

/** Turns any failure into a message. Unexpected errors are logged, never leaked. */
export function publicMessage(e: unknown): string {
  if (e instanceof ServiceError) return e.message;
  console.error(e);
  return "Something went wrong on the server and nothing was saved. Try again in a moment.";
}

export function isUniqueViolation(e: unknown, constraint: string): boolean {
  const err = e as { code?: string; constraint?: string };
  return err?.code === "23505" && err.constraint === constraint;
}
