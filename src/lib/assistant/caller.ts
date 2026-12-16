import "server-only";
import type { Session } from "../auth";
import type { Caller } from "./tools";
export const callerFrom = (s: Session, channel: Caller["channel"]): Caller => ({ actor: s.actor, name: s.name, role: s.role, dbWrite: s.dbWrite, channel });
