import { clerkError, type Route, route, stringField } from "../http";
import { newClerkId } from "../ids";
import { createUser } from "../userMutations";
import { fapiResponse, withBrowserClient } from "./browserClient";

const formError = (code: string, message: string, paramName: string) =>
  clerkError(422, code, message, { param_name: paramName });

/**
 * `POST /v1/client/sign_ups`. An email and password sign-up
 * completes at once: the instance does not ask for email verification, so
 * the user and their session exist as soon as the form is sent, and clerk-js
 * signs the browser in. Specs that sign up a fresh user through the UI rely
 * on this.
 */
export const fapiSignUpRoutes: Route[] = [
  route(
    "POST",
    "/v1/client/sign_ups",
    withBrowserClient(async (context, client) => {
      const body = await context.body();
      const email = stringField(body, "email_address")?.trim();
      const password = stringField(body, "password");
      if (!email) {
        return formError(
          "form_param_missing",
          "Enter an email address.",
          "email_address"
        );
      }
      if (!password) {
        return formError("form_param_missing", "Enter a password.", "password");
      }
      const result = createUser(context.state, {
        email_address: [email],
        password,
        first_name: stringField(body, "first_name"),
        last_name: stringField(body, "last_name"),
      });
      if (!result.ok) {
        return formError(result.code, result.message, "email_address");
      }
      const { user } = result;
      const session = context.state.createSession(user.id, client.id);
      const now = Date.now();
      return fapiResponse(context, client, {
        object: "sign_up_attempt",
        id: newClerkId("sua"),
        status: "complete",
        required_fields: ["email_address", "password"],
        optional_fields: ["first_name", "last_name"],
        missing_fields: [],
        unverified_fields: [],
        verifications: {
          email_address: null,
          phone_number: null,
          web3_wallet: null,
          external_account: null,
        },
        username: null,
        email_address: email,
        phone_number: null,
        web3_wallet: null,
        external_account_strategy: null,
        external_account: null,
        has_password: true,
        unsafe_metadata: {},
        public_metadata: {},
        first_name: user.firstName,
        last_name: user.lastName,
        created_session_id: session.id,
        created_user_id: user.id,
        abandon_at: now + 24 * 60 * 60 * 1000,
        legal_accepted_at: null,
      });
    })
  ),
];
