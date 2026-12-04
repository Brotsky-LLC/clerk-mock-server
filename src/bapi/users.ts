import {
  clerkError,
  json,
  type MockContext,
  notFound,
  type Route,
  route,
} from "../http";
import { serializeUser } from "../serialize/user";
import type { MockUser } from "../types";
import { createUser, mergeUserMetadata, updateUser } from "../userMutations";

const listParams = (url: URL, name: string): string[] => [
  ...url.searchParams.getAll(name),
  ...url.searchParams.getAll(`${name}[]`),
];

/** The users `GET /v1/users` and `/v1/users/count` match, newest first. */
const filterUsers = (context: MockContext): MockUser[] => {
  const { url, state } = context;
  const emails = listParams(url, "email_address").map((e) => e.toLowerCase());
  const ids = listParams(url, "user_id");
  const externalIds = listParams(url, "external_id");
  const query = url.searchParams.get("query")?.toLowerCase();
  return [...state.users.values()]
    .filter(
      (user) =>
        (!emails.length ||
          user.emailAddresses.some((e) => emails.includes(e.emailAddress))) &&
        (!ids.length || ids.includes(user.id)) &&
        (!externalIds.length ||
          (user.externalId !== null &&
            externalIds.includes(user.externalId))) &&
        (!query ||
          [
            user.id,
            user.firstName,
            user.lastName,
            user.username,
            ...user.emailAddresses.map((e) => e.emailAddress),
          ].some((value) => value?.toLowerCase().includes(query)))
    )
    .sort((a, b) => b.createdAt - a.createdAt);
};

const withUser =
  (
    handler: (
      context: MockContext,
      user: MockUser
    ) => Promise<Response> | Response
  ) =>
  (context: MockContext, [userId]: string[]) => {
    const user = context.state.users.get(userId);
    return user ? handler(context, user) : notFound("User");
  };

const backendUser = (user: MockUser) => json(serializeUser(user, "backend"));

export const bapiUserRoutes: Route[] = [
  route("GET", "/v1/users", (context) => {
    const limit = Number(context.url.searchParams.get("limit") ?? 10);
    const offset = Number(context.url.searchParams.get("offset") ?? 0);
    const users = filterUsers(context).slice(offset, offset + limit);
    return json(users.map((user) => serializeUser(user, "backend")));
  }),
  route("GET", "/v1/users/count", (context) =>
    json({ object: "total_count", total_count: filterUsers(context).length })
  ),
  route("POST", "/v1/users", async (context) => {
    const result = createUser(context.state, await context.body());
    return result.ok
      ? backendUser(result.user)
      : clerkError(422, result.code, result.message);
  }),
  route(
    "GET",
    "/v1/users/:id",
    withUser((_, user) => backendUser(user))
  ),
  route(
    "PATCH",
    "/v1/users/:id",
    withUser(async (context, user) =>
      backendUser(updateUser(context.state, user, await context.body()))
    )
  ),
  route(
    "PATCH",
    "/v1/users/:id/metadata",
    withUser(async (context, user) =>
      backendUser(mergeUserMetadata(context.state, user, await context.body()))
    )
  ),
  route("DELETE", "/v1/users/:id", (context, [userId]) =>
    context.state.deleteUser(userId)
      ? json({ object: "user", id: userId, deleted: true })
      : notFound("User")
  ),
  route(
    "POST",
    "/v1/users/:id/lock",
    withUser((context, user) => {
      user.locked = true;
      context.state.persist();
      return backendUser(user);
    })
  ),
  route(
    "POST",
    "/v1/users/:id/unlock",
    withUser((context, user) => {
      user.locked = false;
      context.state.persist();
      return backendUser(user);
    })
  ),
  // mock users never enrol in MFA, so there is nothing to remove.
  route(
    "DELETE",
    "/v1/users/:id/mfa",
    withUser((_, user) => json({ user_id: user.id }))
  ),
  route(
    "POST",
    "/v1/users/:id/ban",
    withUser((context, user) => {
      user.banned = true;
      for (const session of context.state.sessions.values()) {
        if (session.userId === user.id)
          context.state.endSession(session.id, "revoked");
      }
      context.state.persist();
      return backendUser(user);
    })
  ),
  route(
    "POST",
    "/v1/users/:id/unban",
    withUser((context, user) => {
      user.banned = false;
      context.state.persist();
      return backendUser(user);
    })
  ),
  route(
    "POST",
    "/v1/users/:id/password/set_compromised",
    withUser((context, user) => {
      user.passwordCompromised = true;
      context.state.persist();
      return backendUser(user);
    })
  ),
  route(
    "POST",
    "/v1/users/:id/password/unset_compromised",
    withUser((context, user) => {
      user.passwordCompromised = false;
      context.state.persist();
      return backendUser(user);
    })
  ),
];
