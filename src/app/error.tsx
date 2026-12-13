"use client";
export default function Error({ error, reset }: { error: Error; reset: () => void }) {
  return <div className="py-20 text-center"><h1 className="font-display text-2xl font-semibold">Something went wrong</h1><p className="mt-2 text-sm text-slate-500">{error.message}</p><button onClick={reset} className="mt-4 rounded-md bg-slate-900 px-4 py-2 text-sm text-white">Try again</button></div>;
}
