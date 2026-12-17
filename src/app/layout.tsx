import type { Metadata } from "next";
import { Bricolage_Grotesque, Inter } from "next/font/google";
import "./globals.css";
import { AppShell } from "@/components/shell";
import { MadeBy } from "@/components/made-by";
import { clerkEnabled } from "@/lib/auth";

const bricolage = Bricolage_Grotesque({ variable: "--font-bricolage", subsets: ["latin"] });
const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "DoorProof | Delivery trust and verification",
  description: "Every delivery status gets checked at the door, before it's saved.",
  authors: [{ name: "Sadiya Maheen Siddiqui", url: "https://github.com/Sadiya-125" }],
  creator: "Sadiya Maheen Siddiqui",
  other: { copyright: "© 2026 Sadiya Maheen Siddiqui. All rights reserved." },
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const body = (
    <html lang="en" className={`${bricolage.variable} ${inter.variable} h-full antialiased`}>
      <body className="min-h-full">
        <AppShell>{children}</AppShell>
        <MadeBy />
      </body>
    </html>
  );
  if (clerkEnabled) {
    const { ClerkProvider } = await import("@clerk/nextjs");
    return <ClerkProvider>{body}</ClerkProvider>;
  }
  return body;
}
