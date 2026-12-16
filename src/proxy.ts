import { NextResponse, type NextRequest, type NextFetchEvent } from "next/server";
import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";

const clerkOn = !!(process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY && process.env.CLERK_SECRET_KEY);
// Twilio webhooks authenticate with X-Twilio-Signature instead of a user session.
// Vapi tool calls and customer links (confirm a delivery, share a location) carry their own signed token.
const isPublic = createRouteMatcher(["/api/twilio/(.*)", "/sign-in(.*)", "/api/assistant/voice/tools", "/confirm/(.*)", "/api/confirm/(.*)", "/share/(.*)", "/api/share/(.*)"]);
const clerk = clerkMiddleware(async (auth, req) => { if (isPublic(req)) return;
  // Pages send signed-out visitors to the sign-in screen; API routes just refuse.
  if (req.nextUrl.pathname.startsWith("/api/")) await auth.protect();
  else await auth.protect({ unauthenticatedUrl: new URL("/sign-in", req.url).toString() }); });

// With Clerk keys: every page and API route requires sign-in (roles enforced server-side).
// Without keys: local role mode, role chosen in Settings; API routes still enforce role.
export default function proxy(req: NextRequest, ev: NextFetchEvent) {
  if (clerkOn) return clerk(req, ev);
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)", "/(api|trpc)(.*)"],
};
