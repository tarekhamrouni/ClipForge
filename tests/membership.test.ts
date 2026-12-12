import type { IncomingMessage, ServerResponse } from "node:http";
import { afterEach, expect, test, vi } from "vitest";
import billing from "../api/billing";
const stripe = vi.hoisted(() => ({
  prices: vi.fn(),
  newPrice: vi.fn(),
  configs: vi.fn(),
  newConfig: vi.fn(),
  list: vi.fn(),
  retrieve: vi.fn(),
  create: vi.fn(),
  portal: vi.fn(),
  invoices: vi.fn(),
}));
vi.mock("stripe", () => ({
  default: class {
    customers = { list: async () => ({ data: [{ id: "fixture", metadata: { clipforge_uid: "owner" } }] }) };
    billingPortal = {
      sessions: { create: stripe.portal },
      configurations: { list: stripe.configs, create: stripe.newConfig },
    };
    subscriptions = { list: stripe.list };
    invoices = { list: stripe.invoices };
    prices = { retrieve: stripe.retrieve, list: stripe.prices, create: stripe.newPrice };
    checkout = { sessions: { list: async () => ({ data: [] }), create: stripe.create } };
  },
}));
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});
function services(grant: null | { premium: boolean; expires_at: string | null }, paid: boolean) {
  vi.stubEnv("APP_URL", "https://example.test");
  vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_fixture");
  vi.stubEnv("STRIPE_PRICE_ID", "monthly");
  vi.stubEnv("STRIPE_PRODUCT_ID", "");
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
            id: "sub_fixture",
            status: "active",
            metadata: { clipforge_uid: "owner" },
            items: {
              data: [
                {
                  current_period_end: 1900000000,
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

test("production checkout uses the configured ClipForge product and Vercel domain", async () => {
  services(null, false);
  vi.stubEnv("VERCEL_ENV", "production");
  vi.stubEnv("STRIPE_SECRET_KEY", "sk_live_fixture");
  vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", "clipforge.example");
  for (const k of ["APP_URL", "STRIPE_PRICE_ID", "STRIPE_PRODUCT_ID"]) vi.stubEnv(k, undefined);
  const plan = {
    active: true,
    unit_amount: 1000,
    currency: "usd",
    recurring: { interval: "month", interval_count: 1, usage_type: "licensed" },
  };
  stripe.retrieve.mockResolvedValueOnce({ ...plan, product: "wrong" });
  expect(await request("checkout")).toMatchObject({ code: 503 });
  expect(stripe.retrieve).toHaveBeenCalledWith("price_1UlzHAGkx2jIQTNxWiWsqG7F");
  vi.stubEnv("STRIPE_PRICE_ID", "price_1UlwzAGkx2jIQTNxAPiq2LMx");
  stripe.retrieve.mockResolvedValueOnce({
    ...plan,
    product: "prod_VnY51VDNv6n7CX",
    currency: "sek",
    unit_amount: 10000,
  });
  expect(await request("checkout")).toMatchObject({ code: 503 });
  expect(stripe.create).not.toHaveBeenCalled();
  stripe.retrieve.mockResolvedValueOnce({ ...plan, product: "prod_VnY51VDNv6n7CX" });
  stripe.create.mockResolvedValue({ url: "https://checkout.example/" });
  expect(await request("checkout")).toMatchObject({ code: 200, url: "https://checkout.example/" });
  expect(stripe.retrieve).toHaveBeenLastCalledWith("price_1UlzHAGkx2jIQTNxWiWsqG7F");
  expect(stripe.create.mock.calls[0][0]).toMatchObject({
    line_items: [{ price: "price_1UlzHAGkx2jIQTNxWiWsqG7F", quantity: 1 }],
    success_url: "https://clipforge.example/?billing=success",
  });
});

test("live portal uses the supplied configuration and the signed-in customer", async () => {
  services(null, true);
  vi.stubEnv("VERCEL_ENV", "production");
  vi.stubEnv("STRIPE_SECRET_KEY", "sk_live_fixture");
  vi.stubEnv("STRIPE_PORTAL_CONFIGURATION_ID", undefined);
  stripe.portal.mockResolvedValue({ url: "https://portal.example/" });
  expect(await request("portal")).toEqual({ code: 200, url: "https://portal.example/" });
  expect(stripe.portal).toHaveBeenCalledWith({
    customer: "fixture",
    configuration: "bpc_1UlydoGkx2jIQTNxu7bfPmWB",
    return_url: "https://example.test/?billing=return",
  });
});
test("test subscriptions use the test portal, including when a subscriber clicks checkout", async () => {
  services(null, true);
  vi.stubEnv("VERCEL_ENV", "development");
  vi.stubEnv("STRIPE_PORTAL_CONFIGURATION_ID", undefined);
  stripe.portal.mockResolvedValue({ url: "https://portal.example/" });
  await request("checkout");
  expect(stripe.portal.mock.calls[0][0]).not.toHaveProperty("configuration");
  vi.stubEnv("STRIPE_PORTAL_CONFIGURATION_ID", "bpc_test");
  await request("portal");
  expect(stripe.portal.mock.calls[1][0].configuration).toBe("bpc_test");
  expect(stripe.create).not.toHaveBeenCalled();
});

test("billing reports distinct configuration problems without disclosing keys", async () => {
  services(null, false);
  for (const [key, reason] of [
    ["", "missing the Stripe server key"],
    ["pk_live_fixture", "publishable key"],
    ["other_fixture", "format is invalid"],
  ]) {
    vi.stubEnv("STRIPE_SECRET_KEY", key);
    const result = await request();
    expect(result).toMatchObject({ code: 503, error: expect.stringContaining(reason) });
    expect(JSON.stringify(result)).not.toContain("fixture");
  }
});
test("membership does not depend on a checkout return URL", async () => {
  services(null, true);
  vi.stubEnv("APP_URL", undefined);
  vi.stubEnv("VERCEL_ENV", "preview");
  vi.stubEnv("STRIPE_TEST_SECRET_KEY", "sk_test_fixture");
  vi.stubEnv("VERCEL_BRANCH_URL", undefined);
  vi.stubEnv("VERCEL_URL", undefined);
  stripe.prices.mockResolvedValue({ data: [{ id: "monthly" }] });
  expect(await request()).toMatchObject({ premium: true, code: 200 });
  expect(await request("portal")).toMatchObject({ code: 503, error: expect.stringContaining("return URL") });
});
test("live billing has a stable return domain when Vercel system variables are off", async () => {
  services(null, true);
  vi.stubEnv("STRIPE_SECRET_KEY", "  sk_live_fixture  ");
  for (const name of ["VERCEL_ENV", "VERCEL_PROJECT_PRODUCTION_URL", "STRIPE_PRICE_ID", "APP_URL"])
    vi.stubEnv(name, undefined);
  stripe.portal.mockResolvedValue({ url: "https://portal.example/" });
  expect(await request("portal")).toMatchObject({ code: 200 });
  expect(stripe.portal.mock.calls[0][0].return_url).toBe(
    "https://clip-forge-self.vercel.app/?billing=return",
  );
});

test("billing details return only customer invoices and a renewal date", async () => {
  services(null, true);
  stripe.invoices.mockResolvedValue({
    data: [
      { status: "draft" },
      {
        status: "paid",
        number: "A-1",
        total: 1000,
        currency: "usd",
        created: 123,
        hosted_invoice_url: "https://invoice.example",
        invoice_pdf: "https://pdf.example",
        metadata: { internal: true },
      },
    ],
  });
  expect(await request("details")).toEqual({
    code: 200,
    hasCustomer: true,
    subscription: { status: "active", ending: false, date: 1900000000, canCancel: true },
    invoices: [
      {
        number: "A-1",
        total: 1000,
        currency: "usd",
        date: 123,
        status: "paid",
        url: "https://invoice.example",
        pdf: "https://pdf.example",
      },
    ],
  });
  expect(stripe.invoices).toHaveBeenCalledWith({ customer: "fixture", limit: 12 });
  stripe.invoices.mockRejectedValue(new Error("unavailable"));
  expect(await request("details")).toMatchObject({ invoices: null, subscription: { status: "active" } });
});
test("Stripe confirms cancellation for the authenticated subscription and handles payment updates", async () => {
  services(null, true);
  stripe.portal.mockResolvedValue({ url: "https://portal.example/" });
  expect(await request("cancel")).toMatchObject({ code: 200 });
  expect(stripe.portal.mock.calls[0][0]).toMatchObject({
    customer: "fixture",
    flow_data: {
      type: "subscription_cancel",
      subscription_cancel: { subscription: "sub_fixture" },
      after_completion: {
        type: "redirect",
        redirect: { return_url: "https://example.test/?billing=return" },
      },
    },
  });
  await request("payment");
  expect(stripe.portal.mock.calls[1][0].flow_data.type).toBe("payment_method_update");
});
test("a scheduled cancellation or unrelated subscription cannot start a cancellation", async () => {
  services(null, false);
  const sub = {
    status: "active",
    metadata: { clipforge_uid: "owner" },
    cancel_at_period_end: true,
    cancel_at: 1900000000,
    items: { data: [] },
  };
  stripe.list.mockResolvedValue({ data: [sub] });
  stripe.invoices.mockResolvedValue({ data: [] });
  expect(await request("details")).toMatchObject({
    subscription: { ending: true, canCancel: false, date: 1900000000 },
  });
  expect(await request("cancel")).toMatchObject({ code: 409 });
  stripe.list.mockResolvedValue({
    data: [{ ...sub, cancel_at_period_end: false, cancel_at: null, metadata: { clipforge_uid: "other" } }],
  });
  expect(await request("cancel")).toMatchObject({ code: 409 });
  expect(stripe.portal).not.toHaveBeenCalled();
  expect(stripe.create).not.toHaveBeenCalled();
});

test("preview rejects live and missing keys and production rejects test keys", async () => {
  services(null, false);
  vi.stubEnv("VERCEL_ENV", "preview");
  vi.stubEnv("STRIPE_SECRET_KEY", "sk_live_fixture");
  for (const key of [undefined, "sk_live_fixture", "pk_test_fixture"]) {
    vi.stubEnv("STRIPE_TEST_SECRET_KEY", key);
    expect(await request("checkout")).toMatchObject({
      code: 503,
      error: expect.stringContaining("STRIPE_TEST_SECRET_KEY"),
    });
  }
  vi.stubEnv("VERCEL_ENV", "production");
  vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_fixture");
  expect(await request("checkout")).toMatchObject({ code: 503 });
  expect(stripe.prices).not.toHaveBeenCalled();
  expect(stripe.create).not.toHaveBeenCalled();
});
test("preview bypasses grants, provisions a sandbox plan and returns to the preview", async () => {
  services({ premium: true, expires_at: null }, false);
  vi.stubEnv("VERCEL_ENV", "preview");
  vi.stubEnv("VERCEL_BRANCH_URL", "preview.example.test");
  vi.stubEnv("STRIPE_TEST_SECRET_KEY", "sk_test_fixture");
  vi.stubEnv("STRIPE_PRODUCT_ID", "prod_live");
  stripe.prices.mockResolvedValue({ data: [] });
  expect(await request()).toMatchObject({ premium: false, manual: false });
  expect(stripe.newPrice).not.toHaveBeenCalled();
  stripe.newPrice.mockResolvedValue({ id: "sandbox" });
  stripe.retrieve.mockResolvedValue({
    active: true,
    currency: "usd",
    unit_amount: 1000,
    recurring: { interval: "month", interval_count: 1, usage_type: "licensed" },
  });
  stripe.create.mockResolvedValue({ url: "https://checkout.example/" });
  expect(await request("checkout")).toMatchObject({ code: 200 });
  expect(stripe.newPrice.mock.calls[0][0]).toMatchObject({
    currency: "usd",
    unit_amount: 1000,
    recurring: { interval: "month" },
  });
  expect(stripe.create.mock.calls[0][0]).toMatchObject({
    line_items: [{ price: "sandbox", quantity: 1 }],
    success_url: "https://preview.example.test/?billing=success",
    cancel_url: "https://preview.example.test/?billing=cancel",
  });
});
test("sandbox subscriptions use a separate portal and cancellation flow", async () => {
  services(null, true);
  vi.stubEnv("VERCEL_ENV", "preview");
  vi.stubEnv("VERCEL_URL", "preview.example.test");
  vi.stubEnv("VERCEL_BRANCH_URL", undefined);
  vi.stubEnv("STRIPE_TEST_SECRET_KEY", "sk_test_fixture");
  vi.stubEnv("STRIPE_PORTAL_CONFIGURATION_ID", "live_config");
  stripe.prices.mockResolvedValue({ data: [{ id: "monthly" }] });
  stripe.configs.mockResolvedValue({ data: [] });
  stripe.newConfig.mockResolvedValue({ id: "sandbox_config" });
  stripe.portal.mockResolvedValue({ url: "https://portal.example/" });
  expect(await request("cancel")).toMatchObject({ code: 200 });
  expect(stripe.portal.mock.calls[0][0]).toMatchObject({
    configuration: "sandbox_config",
    return_url: "https://preview.example.test/?billing=return",
    flow_data: { type: "subscription_cancel" },
  });
  expect(stripe.newPrice).not.toHaveBeenCalled();
});
