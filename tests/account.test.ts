import type { IncomingMessage, ServerResponse } from "node:http";
import { vi, test, beforeEach, afterEach, expect } from "vitest";
import account from "../api/account";
const mock = vi.hoisted(() => ({
  getUser: vi.fn(),
  getClaims: vi.fn(),
  deleteUser: vi.fn(),
  list: vi.fn(),
  search: vi.fn(),
  plans: vi.fn(),
  sessions: vi.fn(),
  expire: vi.fn(),
}));
vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    auth: { getUser: mock.getUser, getClaims: mock.getClaims, admin: { deleteUser: mock.deleteUser } },
  }),
}));
vi.mock("stripe", () => ({
  default: class {
    customers = { list: mock.list, search: mock.search };
    checkout = { sessions: { list: mock.sessions, expire: mock.expire } };
    subscriptions = { list: mock.plans };
  },
}));
beforeEach(() => {
  vi.stubEnv("VERCEL_ENV", "production");
  vi.stubEnv("SUPABASE_SECRET_KEY", "fixture");
  vi.stubEnv("STRIPE_SECRET_KEY", "sk_live_fixture");
  mock.getUser.mockResolvedValue({ data: { user: { id: "owner", email: "owner@example.test" } } });
  mock.getClaims.mockResolvedValue({
    data: {
      claims: { sub: "owner", amr: [{ method: "password", timestamp: Math.floor(Date.now() / 1000) }] },
    },
  });
  mock.list.mockResolvedValue({ data: [{ id: "unrelated", metadata: { clipforge_uid: "other" } }] });
  mock.search.mockResolvedValue({ data: [{ id: "customer", metadata: { clipforge_uid: "owner" } }] });
  mock.plans.mockResolvedValue({ data: [] });
  mock.sessions.mockResolvedValue({ data: [] });
  mock.deleteUser.mockResolvedValue({ error: null });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetAllMocks();
});
async function attempt(confirm = "DELETE") {
  const req = {
    method: "DELETE",
    headers: { authorization: "Bearer fixture", "x-clipforge-confirm": confirm },
    url: "/api/account?id=other",
  } as unknown as IncomingMessage;
  const res = { setHeader() {}, end() {} } as unknown as ServerResponse;
  await account(req, res);
  return res.statusCode;
}
test("deletion requires explicit confirmation, trusted environment and recent password authentication", async () => {
  expect(await attempt("")).toBe(400);
  mock.getClaims.mockResolvedValueOnce({
    data: { claims: { sub: "owner", amr: [{ method: "password", timestamp: 1 }] } },
  });
  expect(await attempt()).toBe(403);
  mock.getUser.mockResolvedValueOnce({ data: { user: null }, error: true });
  expect(await attempt()).toBe(401);
  vi.stubEnv("VERCEL_ENV", "preview");
  expect(await attempt()).toBe(503);
  vi.stubEnv("VERCEL_ENV", "production");
  vi.stubEnv("SUPABASE_SECRET_KEY", "");
  expect(await attempt()).toBe(503);
  expect(mock.deleteUser).not.toHaveBeenCalled();
});
test("blocks deletion for active, ending and past-due plans or billing outages", async () => {
  for (const status of ["active", "past_due", "trialing", "unpaid", "incomplete", "paused"]) {
    mock.plans.mockResolvedValueOnce({ data: [{ status, cancel_at_period_end: true }] });
    expect(await attempt()).toBe(409);
  }
  mock.search.mockRejectedValueOnce(Error("offline"));
  expect(await attempt()).toBe(503);
  expect(mock.deleteUser).not.toHaveBeenCalled();
});
test("closes pending checkout and deletes only the authenticated user after a plan ends", async () => {
  mock.plans.mockResolvedValue({ data: [{ status: "canceled" }] });
  mock.sessions.mockResolvedValue({ data: [{ id: "pending", metadata: { clipforge_uid: "owner" } }] });
  expect(await attempt()).toBe(200);
  expect(mock.expire).toHaveBeenCalledWith("pending");
  expect(mock.plans).toHaveBeenCalledTimes(1);
  expect(mock.plans.mock.calls[0][0].customer).toBe("customer");
  expect(mock.deleteUser).toHaveBeenCalledWith("owner");
});
test("free account without a Stripe record can close, admin failure is reported", async () => {
  mock.search.mockResolvedValue({ data: [] });
  mock.deleteUser.mockResolvedValueOnce({ error: true });
  expect(await attempt()).toBe(503);
  expect(await attempt()).toBe(200);
  expect(mock.plans).not.toHaveBeenCalled();
});
