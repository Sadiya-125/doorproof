"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { LayoutDashboard, Package, Bike, BadgeCheck, Siren, Link2, BrainCircuit, Settings } from "lucide-react";
import { cn } from "@/lib/utils";

const items = [
  { href: "/", label: "Overview", icon: LayoutDashboard },
  { href: "/shipments", label: "Shipments", icon: Package },
  { href: "/rider", label: "Rider Simulator", icon: Bike },
  { href: "/verification", label: "Verification Centre", icon: BadgeCheck },
  { href: "/investigations", label: "Investigations", icon: Siren },
  { href: "/trusttrace", label: "TrustTrace", icon: Link2 },
  { href: "/predictive", label: "Predictive Intelligence", icon: BrainCircuit },
  { href: "/settings", label: "Settings", icon: Settings },
];

export function Nav({ mobile }: { role: string; mobile?: boolean }) {
  const path = usePathname();
  const active = (h: string) => (h === "/" ? path === "/" : path.startsWith(h));
  if (mobile)
    return (
      <nav className="flex gap-1 overflow-x-auto bg-[#0b1630] px-2 py-2">
        {items.map((i) => (
          <Link key={i.href} href={i.href} className={cn("flex items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 py-1.5 text-xs", active(i.href) ? "bg-white/10 text-white" : "text-slate-300")}>
            <i.icon className="size-3.5" />{i.label}
          </Link>
        ))}
      </nav>
    );
  return (
    <nav className="flex flex-col gap-0.5 px-3" aria-label="Main">
      {items.map((i) => (
        <Link key={i.href} href={i.href} aria-current={active(i.href) ? "page" : undefined}
          className={cn("flex items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors", active(i.href) ? "bg-white/10 font-medium text-white" : "hover:bg-white/5 hover:text-white")}>
          <i.icon className="size-4" />{i.label}
        </Link>
      ))}
    </nav>
  );
}
