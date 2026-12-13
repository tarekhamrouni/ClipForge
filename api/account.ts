import type { IncomingMessage, ServerResponse } from "node:http";
import Stripe from "stripe";
import { createClient } from "@supabase/supabase-js";
import { defaultUrl, defaultKey } from "../src/publicConfig.js";
import type { ApiRequest, ApiResponse, Settings } from "../server/platform.js";

export default async function account(req: IncomingMessage, res: ServerResponse) {
  return handleAccount(req, res, process.env);
}
export async function handleAccount(req: ApiRequest, res: ApiResponse, settings: Settings) {
  res.setHeader("Content-Type", "application/json");
  res.setHeader("Cache-Control", "private, no-store");
  function reply(status: number, body: object) {
    res.statusCode = status;
    res.end(JSON.stringify(body));
  }
  if (req.method !== "DELETE" || req.headers["x-clipforge-confirm"] !== "DELETE")
    return reply(400, { error: "Confirm account deletion first." });
  const token = req.headers.authorization?.match(/^Bearer (\S+)$/)?.[1];
  if (!token) return reply(401, { error: "Log in again before deleting your account." });
  const {
    VERCEL_ENV,
    STRIPE_SECRET_KEY,
    SUPABASE_SECRET_KEY,
    NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  } = settings;
  const secret = SUPABASE_SECRET_KEY?.trim(),
    key = STRIPE_SECRET_KEY?.trim();
  // Preview shares production authentication. Only the production site can close accounts.
  if ((settings.APP_ENV ?? VERCEL_ENV) !== "production" || !secret || !key || !/^(sk|rk)_live_/.test(key))
    return reply(503, {
      error: "Self-service deletion is unavailable. Please contact support for deletion.",
    });
  const url = NEXT_PUBLIC_SUPABASE_URL || defaultUrl;
  const options = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };
  try {
    const auth = createClient(url, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || defaultKey, options).auth;
    const {
      data: { user },
      error,
    } = await auth.getUser(token);
    if (error || !user?.email) return reply(401, { error: "Sign in again." });
    const { data } = await auth.getClaims(token);
    const now = Math.floor(Date.now() / 1000);
    if (
      !data ||
      data.claims.sub !== user.id ||
      !data.claims.amr?.some(
        (a) =>
          typeof a === "object" &&
          a.method === "password" &&
          a.timestamp >= now - 180 &&
          a.timestamp <= now + 30,
      )
    )
      return reply(403, { error: "Re-enter your password to confirm deletion." });
    const stripe = new Stripe(key, { timeout: 8000, maxNetworkRetries: 1 });
    // Check both the current billing email and older profiles bound to this Supabase ID.
    const [matches, linked] = await Promise.all([
      stripe.customers.list({ email: user.email, limit: 100 }),
      stripe.customers.search({ query: "metadata['clipforge_uid']:'" + user.id + "'", limit: 100 }),
    ]);
    if (matches.has_more || linked.has_more)
      return reply(409, { error: "Please contact support to review your billing profiles." });
    const ids = new Set(
      [...matches.data, ...linked.data].filter((c) => c.metadata.clipforge_uid === user.id).map((c) => c.id),
    );
    for (const customer of ids) {
      const open = await stripe.checkout.sessions.list({ customer, status: "open", limit: 100 });
      if (open.has_more) return reply(409, { error: "Please contact support about pending checkouts." });
      for (const session of open.data) {
        if (session.metadata?.clipforge_uid === user.id) await stripe.checkout.sessions.expire(session.id);
      }
      const plans = await stripe.subscriptions.list({ customer, status: "all", limit: 100 });
      if (plans.has_more || plans.data.some((s) => !["canceled", "incomplete_expired"].includes(s.status)))
        return reply(409, {
          error:
            "Cancel your plan in Billing and wait for it to end, or contact support for earlier closure.",
        });
    }
    const admin = createClient(url, secret, options);
    const result = await admin.auth.admin.deleteUser(user.id);
    if (result.error) return reply(503, { error: "Could not delete the account. Contact support for help." });
    return reply(200, { deleted: true });
  } catch {
    return reply(503, { error: "Could not confirm account deletion. Please try again or contact support." });
  }
}
