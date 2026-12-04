import {
  booleanField,
  clerkError,
  json,
  type MockContext,
  notFound,
  type Route,
  route,
  stringField,
} from "../http";
import { serializeEmailAddress, serializePhoneNumber } from "../serialize/user";
import { newEmailAddress, newPhoneNumber } from "../userMutations";

/** Applies `verified` / `primary` from a create or update body. */
const applyEmailFlags = (
  context: MockContext,
  body: Record<string, unknown>,
  emailAddressId: string
): Response => {
  const user = context.state.findUserByEmailAddressId(emailAddressId);
  const email = user?.emailAddresses.find((e) => e.id === emailAddressId);
  if (!user || !email) return notFound("Email address");
  const verified = booleanField(body, "verified");
  if (verified !== undefined) email.verified = verified;
  if (booleanField(body, "primary")) user.primaryEmailAddressId = email.id;
  email.updatedAt = Date.now();
  user.updatedAt = email.updatedAt;
  context.state.persist();
  return json(serializeEmailAddress(email));
};

const applyPhoneFlags = (
  context: MockContext,
  body: Record<string, unknown>,
  phoneNumberId: string
): Response => {
  const user = context.state.findUserByPhoneNumberId(phoneNumberId);
  const phone = user?.phoneNumbers.find((p) => p.id === phoneNumberId);
  if (!user || !phone) return notFound("Phone number");
  const verified = booleanField(body, "verified");
  if (verified !== undefined) phone.verified = verified;
  if (booleanField(body, "primary")) user.primaryPhoneNumberId = phone.id;
  phone.updatedAt = Date.now();
  user.updatedAt = phone.updatedAt;
  context.state.persist();
  return json(serializePhoneNumber(phone));
};

export const bapiIdentifierRoutes: Route[] = [
  route("GET", "/v1/email_addresses/:id", (context, [id]) => {
    const email = context.state
      .findUserByEmailAddressId(id)
      ?.emailAddresses.find((e) => e.id === id);
    return email
      ? json(serializeEmailAddress(email))
      : notFound("Email address");
  }),
  route("POST", "/v1/email_addresses", async (context) => {
    const body = await context.body();
    const user = context.state.users.get(stringField(body, "user_id") ?? "");
    const address = stringField(body, "email_address");
    if (!user || !address) return notFound("User");
    if (context.state.findUserByEmail(address)) {
      return clerkError(
        422,
        "form_identifier_exists",
        "That email address is taken. Please try another."
      );
    }
    const email = newEmailAddress(address, false);
    user.emailAddresses.push(email);
    return applyEmailFlags(context, body, email.id);
  }),
  route("PATCH", "/v1/email_addresses/:id", async (context, [id]) =>
    applyEmailFlags(context, await context.body(), id)
  ),
  route("DELETE", "/v1/email_addresses/:id", (context, [id]) => {
    const user = context.state.findUserByEmailAddressId(id);
    if (!user) return notFound("Email address");
    user.emailAddresses = user.emailAddresses.filter((e) => e.id !== id);
    if (user.primaryEmailAddressId === id)
      user.primaryEmailAddressId = user.emailAddresses[0]?.id ?? null;
    context.state.persist();
    return json({ object: "email_address", id, deleted: true });
  }),
  route("POST", "/v1/phone_numbers", async (context) => {
    const body = await context.body();
    const user = context.state.users.get(stringField(body, "user_id") ?? "");
    const number = stringField(body, "phone_number");
    if (!user || !number) return notFound("User");
    const phone = newPhoneNumber(number, false);
    user.phoneNumbers.push(phone);
    return applyPhoneFlags(context, body, phone.id);
  }),
  route("PATCH", "/v1/phone_numbers/:id", async (context, [id]) =>
    applyPhoneFlags(context, await context.body(), id)
  ),
  route("DELETE", "/v1/phone_numbers/:id", (context, [id]) => {
    const user = context.state.findUserByPhoneNumberId(id);
    if (!user) return notFound("Phone number");
    user.phoneNumbers = user.phoneNumbers.filter((p) => p.id !== id);
    if (user.primaryPhoneNumberId === id)
      user.primaryPhoneNumberId = user.phoneNumbers[0]?.id ?? null;
    context.state.persist();
    return json({ object: "phone_number", id, deleted: true });
  }),
];
