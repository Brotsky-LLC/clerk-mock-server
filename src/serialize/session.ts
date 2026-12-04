import type { MockSession } from "../types";

/** A session as the Backend API returns it. */
export const serializeBackendSession = (session: MockSession) => ({
  object: "session",
  id: session.id,
  client_id: session.clientId,
  user_id: session.userId,
  status: session.status,
  last_active_at: session.lastActiveAt,
  last_active_organization_id: null,
  expire_at: session.expireAt,
  abandon_at: session.abandonAt,
  actor: null,
  latest_activity: null,
  created_at: session.createdAt,
  updated_at: session.updatedAt,
});
