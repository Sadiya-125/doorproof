import { signToken, tokensEnabled } from "./token";

/** Private link a customer can open to answer a pending check by voice or with one tap. Valid for two days. */
export const confirmLink = (verificationId: string, origin: string | null) =>
  origin && tokensEnabled() ? `${origin}/confirm/${signToken("customer", { verificationId }, 48 * 3600)}` : null;
