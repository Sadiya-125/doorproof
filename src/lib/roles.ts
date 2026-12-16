/** Who can open what. Shared by the server guards, the navigation and the role picker, so they cannot drift apart. */
export type Role = "admin" | "supervisor" | "rider";
export const ROLES: Role[] = ["rider", "supervisor", "admin"];

export const ROLE_INFO: Record<Role, { label: string; summary: string; can: string[]; cannot: string }> = {
  rider: {
    label: "Rider", summary: "I deliver parcels and record what happened at the door.",
    can: ["Rider App with live location checks", "Send the customer OTP and doorstep messages", "Submit Delivered or Undelivered with proof"],
    cannot: "Cannot see the control tower, cases or the ledger",
  },
  supervisor: {
    label: "Supervisor", summary: "I review held deliveries and decide what happens next.",
    can: ["Control Tower, shipments and insights", "Approve, reject or send back a case", "Check the TrustTrace ledger"],
    cannot: "Cannot submit delivery statuses or change data",
  },
  admin: {
    label: "Administrator", summary: "I run the platform and manage who has access.",
    can: ["Everything a rider and a supervisor can do", "Approve and change people's roles", "Change data through the assistant, reset the dataset"],
    cannot: "Needs approval from an existing administrator",
  },
};

const ACCESS: { path: string; roles: Role[] }[] = [
  { path: "/shipments", roles: ["supervisor", "admin"] },
  { path: "/investigations", roles: ["supervisor", "admin"] },
  { path: "/trusttrace", roles: ["supervisor", "admin"] },
  { path: "/insights", roles: ["supervisor", "admin"] },
  { path: "/rider", roles: ["rider", "admin"] },
  { path: "/settings", roles: ["rider", "supervisor", "admin"] },
  { path: "/", roles: ["supervisor", "admin"] },
];
export const rolesFor = (path: string): Role[] => ACCESS.find((a) => path === a.path || (a.path !== "/" && path.startsWith(`${a.path}/`)))?.roles ?? ["admin"];
export const canOpen = (role: Role, path: string) => rolesFor(path).includes(role);
export const homeFor = (role: Role) => (role === "rider" ? "/rider" : "/");
