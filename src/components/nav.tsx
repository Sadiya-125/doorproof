"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { RadioTower, Package, Smartphone, Siren, Link2, LineChart, Settings } from "lucide-react";
import { cn } from "@/lib/utils";
import { canOpen, type Role } from "@/lib/roles";

const ALL = [
  { href: "/", label: "Control Tower", icon: RadioTower },
  { href: "/shipments", label: "Shipments", icon: Package },
  { href: "/rider", label: "Rider App", icon: Smartphone },
  { href: "/investigations", label: "Exceptions", icon: Siren },
  { href: "/trusttrace", label: "TrustTrace", icon: Link2 },
  { href: "/insights", label: "Insights", icon: LineChart },
  { href: "/settings", label: "Settings", icon: Settings },
];

export function Nav({ role, mobile, openExceptions = 0 }: { role: Role; mobile?: boolean; openExceptions?: number }) {
  const path = usePathname();
  const items = ALL.filter((i) => canOpen(role, i.href));
  const active = (h: string) => (h === "/" ? path === "/" : path.startsWith(h));
  if (mobile)
    return (
      <nav className="flex gap-1 overflow-x-auto bg-blue-900 px-2 py-2" aria-label="Main">
        {items.map((i) => (
          <Link key={i.href} href={i.href} aria-current={active(i.href) ? "page" : undefined} className={cn("flex items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 py-1.5 text-xs", active(i.href) ? "bg-white/15 text-white" : "text-blue-100")}>
            <i.icon className="size-3.5" />{i.label}
          </Link>
        ))}
      </nav>
    );
  return (
    <nav className="flex flex-col gap-0.5 px-3" aria-label="Main">
      {items.map((i) => (
        <Link key={i.href} href={i.href} aria-current={active(i.href) ? "page" : undefined}
          className={cn("flex items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors", active(i.href) ? "bg-white/15 font-medium text-white shadow-[inset_3px_0_0_var(--bd-green)]" : "text-blue-100 hover:bg-white/5 hover:text-white")}>
          <i.icon className="size-4" />{i.label}
          {i.href === "/investigations" && openExceptions > 0 ? <span className="ml-auto rounded-full bg-red-500 px-1.5 text-[11px] font-semibold text-white tabular-nums">{openExceptions}</span> : null}
        </Link>
      ))}
    </nav>
  );
}
