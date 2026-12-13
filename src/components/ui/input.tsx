import * as React from "react";
import { cn } from "@/lib/utils";
export function Input({ className, ...p }: React.ComponentProps<"input">) {
  return <input className={cn("h-9 w-full rounded-md border border-slate-200 bg-white px-3 text-sm shadow-xs outline-none placeholder:text-slate-400 focus-visible:ring-2 focus-visible:ring-blue-500", className)} {...p} />;
}
export function Label({ className, ...p }: React.ComponentProps<"label">) {
  return <label className={cn("text-xs font-medium uppercase tracking-wide text-slate-500", className)} {...p} />;
}
