import Link from "next/link";
export default function NotFound() { return <div className="py-20 text-center"><h1 className="font-display text-2xl font-semibold">Not found</h1><p className="mt-2 text-sm text-slate-500">That record does not exist. <Link href="/" className="underline">Back to Overview</Link></p></div>; }
