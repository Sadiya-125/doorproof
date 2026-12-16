/** Turns a stored actor id into a readable name. Safe for client components. */
const FIXED: Record<string, string> = {
  "customer:whatsapp": "Customer, by WhatsApp reply",
  "customer:voice": "Customer, to the voice assistant",
  "customer:link": "Customer, through the confirmation link",
  "customer:share": "Customer, through the location link",
  "supervisor:hub": "Hub supervisor",
  "local:admin": "Administrator (local mode)",
  "local:supervisor": "Supervisor (local mode)",
  "local:rider": "Rider (local mode)",
};

export function actorName(actor: string | null | undefined, names: Record<string, string>): string {
  if (!actor) return "Unknown";
  const [head, ...rest] = actor.split(" ");
  const base = names[head] ?? FIXED[head] ?? (head.startsWith("customer:whatsapp:") ? `Customer, by WhatsApp from ${head.slice(18)}` : head);
  return rest.length ? `${base} ${rest.join(" ")}` : base;
}
