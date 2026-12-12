import type { IncomingMessage, ServerResponse } from "node:http";
import { afterEach, expect, test, vi } from "vitest";
import billing from "../api/billing";
const stripe = vi.hoisted(() => ({ list: vi.fn() }));
vi.mock("stripe", () => ({
  default: class {
    customers = { list: async () => ({ data: [{ id: "fixture", metadata: { clipforge_uid: "owner" } }] }) };
    subscriptions = { list: stripe.list };
  },
}));
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});
function services(grant: null | { premium: boolean; expires_at: string | null }, paid: boolean) {
  vi.stubEnv("APP_URL", "https://example.test");
  vi.stubEnv("STRIPE_SECRET_KEY", "fixture");
  vi.stubEnv("STRIPE_PRICE_ID", "monthly");
  vi.stubGlobal("fetch", async (input: string | URL) => {
    const u = new URL(input);
    if (u.pathname === "/auth/v1/user")
      return Response.json({ id: "owner", email: "owner@example.com", email_confirmed_at: "2026-01-01" });
    if (u.pathname === "/rest/v1/premium_grants" && u.searchParams.get("user_id") === "eq.owner")
      return Response.json(grant ? [grant] : []);
    throw Error("Unexpected request");
  });
  stripe.list.mockResolvedValue({
    data: paid
      ? [
          {
            status: "active",
            metadata: { clipforge_uid: "owner" },
            items: {
              data: [
                {
                  price: {
                    id: "monthly",
                    currency: "usd",
                    unit_amount: 1000,
                    recurring: { interval: "month", interval_count: 1 },
                  },
                },
              ],
            },
          },
        ]
      : [],
  });
}
async function request(action = "status") {
  const req = {
    method: "POST",
    url: "/api/billing?action=" + action,
    headers: { authorization: "Bearer fixture" },
  } as IncomingMessage;
  let body = {};
  const res = {
    setHeader() {},
    end(s: string) {
      body = JSON.parse(s);
    },
  } as unknown as ServerResponse;
  await billing(req, res);
  return { code: res.statusCode, ...body };
}
test("a manual grant works without Stripe and cannot start checkout", async () => {
  services({ premium: true, expires_at: null }, false);
  vi.stubEnv("STRIPE_SECRET_KEY", "");
  expect(await request()).toMatchObject({ code: 200, manual: true, premium: true, manage: false });
  expect(await request("checkout")).toMatchObject({ code: 409 });
});
test("revoked grants fall back to Stripe and expired grants do not grant access", async () => {
  services(null, true);
  expect(await request()).toMatchObject({ manual: false, premium: true, manage: true });
  services({ premium: true, expires_at: "2020-01-01" }, false);
  expect(await request()).toMatchObject({ manual: false, premium: false, manage: false });
});
test("a complimentary user can still manage an existing subscription", async () => {
  services({ premium: true, expires_at: "2099-12-01" }, true);
  expect(await request()).toMatchObject({
    manual: true,
    premium: true,
    manage: true,
    expiresAt: "2099-12-01",
  });
});
