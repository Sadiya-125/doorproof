import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { AuthError } from "./auth";
export function handleError(err: unknown) {
  if (err instanceof AuthError) return NextResponse.json({ error: err.message }, { status: err.status });
  if (err instanceof ZodError) return NextResponse.json({ error: "Invalid input", issues: err.issues }, { status: 400 });
  console.error(err);
  return NextResponse.json({ error: (err as Error).message ?? "Server error" }, { status: 400 });
}
