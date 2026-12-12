import type { IncomingMessage, ServerResponse } from "node:http";
import Stripe from "stripe";
import { createClient } from "@supabase/supabase-js";
import { defaultUrl, defaultKey } from "../src/publicConfig.js";

export function premiumActive(
  sub: Pick<Stripe.Subscription, "status" | "items" | "pause_collection" | "metadata">,
  uid: string,
  price: string,
) {
  return (
    sub.status === "active" &&
    !sub.pause_collection &&
    sub.metadata.clipforge_uid === uid &&
    sub.items.data.some(
      (item) =>
        item.price.id === price &&
        item.price.currency === "usd" &&
        item.price.unit_amount === 1000 &&
        item.price.recurring?.interval === "month" &&
        item.price.recurring.interval_count === 1,
    )
  );
}
export default async function billing(req: IncomingMessage, res: ServerResponse) {
  res.setHeader("Content-Type", "application/json");
  res.setHeader("Cache-Control", "private, no-store");
  function reply(code: number, body: object) {
    res.statusCode = code;
    res.end(JSON.stringify(body));
  }
  const action = new URL(req.url || "/", "https://localhost").searchParams.get("action");
  if (req.method !== "POST" || !action || !["status", "checkout", "portal"].includes(action))
    return reply(400, { error: "Invalid billing request." });
  const token = req.headers.authorization?.match(/^Bearer (\S+)$/)?.[1];
  if (!token) return reply(401, { error: "Please sign in first." });
  const {
    STRIPE_SECRET_KEY: key,
    STRIPE_PRICE_ID: price,
    APP_URL: site,
    NEXT_PUBLIC_SUPABASE_URL: url,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: publishable,
  } = process.env;
  let manual = false;
  let expiresAt: string | null = null;
  const membership = (paid = false, manage = false) =>
    reply(200, { premium: manual || paid, manual, expiresAt, manage });
  try {
    const supabase = createClient(url || defaultUrl, publishable || defaultKey, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: "Bearer " + token } },
    });
    const {
      data: { user },
      error,
    } = await supabase.auth.getUser(token);
    if (error || !user?.email || !user.email_confirmed_at)
      return reply(401, { error: "Sign in to your account first." });
    const uid = user.id;
    // The user's JWT lets Postgres enforce ownership and expiry via RLS.
    // Keep Stripe working if this release precedes the database migration.
    const grant = await supabase
      .from("premium_grants")
      .select("premium,expires_at")
      .eq("user_id", uid)
      .eq("premium", true)
      .abortSignal(AbortSignal.timeout(4500))
      .maybeSingle();
    if (grant.error) console.warn("Premium grant lookup unavailable", grant.error.code);
    manual =
      grant.data?.premium === true &&
      (grant.data.expires_at === null || Date.parse(grant.data.expires_at) > Date.now());
    expiresAt = manual ? (grant.data?.expires_at ?? null) : null;
    if (action === "checkout" && manual)
      return reply(409, { error: "Premium is already active. Refresh your account." });
    if (!key || !price || !site) {
      if (manual && action === "status") return membership();
      return reply(503, { error: "Payments are not configured yet. Free editing is available." });
    }
    const origin = new URL(site).origin;
    const stripe = new Stripe(key, { maxNetworkRetries: 1, timeout: 9000 });
    const matches = await stripe.customers.list({ email: user.email, limit: 100 });
    let customer = matches.data.find((c) => c.metadata.clipforge_uid === uid);
    // Keep membership linked to the Supabase ID if the billing email changes.
    if (!customer)
      customer = (
        await stripe.customers.search({ query: "metadata['clipforge_uid']:'" + uid + "'", limit: 1 })
      ).data[0];
    if (!customer && action === "status") return membership();
    if (!customer && action === "portal") return reply(404, { error: "No billing profile found." });
    if (!customer)
      customer = await stripe.customers.create(
        { email: user.email, metadata: { clipforge_uid: uid } },
        { idempotencyKey: "clipforge-customer-" + uid },
      );
    const customerId = customer.id;
    const subs = (
      await stripe.subscriptions.list({ customer: customerId, price, status: "all", limit: 100 })
    ).data.filter((s) => s.metadata.clipforge_uid === uid);
    const premium = subs.some((s) => premiumActive(s, uid, price));
    const manage = subs.some((s) => !["canceled", "incomplete_expired"].includes(s.status));
    if (action === "status") return membership(premium, manage);
    if (action === "portal" || manage) {
      const portal = await stripe.billingPortal.sessions.create({
        customer: customerId,
        return_url: origin + "/?billing=return",
      });
      return reply(200, { url: portal.url });
    }
    const plan = await stripe.prices.retrieve(price);
    if (
      !plan.active ||
      plan.unit_amount !== 1000 ||
      plan.currency !== "usd" ||
      plan.recurring?.interval !== "month" ||
      plan.recurring.interval_count !== 1 ||
      plan.recurring.usage_type !== "licensed"
    )
      return reply(503, { error: "The $10 monthly plan is unavailable. Please try later." });
    const pending = await stripe.checkout.sessions.list({ customer: customerId, status: "open", limit: 20 });
    const existing = pending.data.find(
      (s) => s.metadata?.clipforge_uid === uid && s.metadata.price === price,
    );
    if (existing?.url) return reply(200, { url: existing.url });
    const session = await stripe.checkout.sessions.create(
      {
        mode: "subscription",
        customer: customerId,
        client_reference_id: uid,
        line_items: [{ price, quantity: 1 }],
        metadata: { clipforge_uid: uid, price },
        subscription_data: { metadata: { clipforge_uid: uid } },
        success_url: origin + "/?billing=success",
        cancel_url: origin + "/?billing=cancel",
      },
      { idempotencyKey: "clipforge-" + uid + "-" + price + "-" + Math.floor(Date.now() / 60000) },
    );
    return reply(200, { url: session.url });
  } catch {
    if (manual && action === "status") return membership();
    return reply(502, { error: "Could not reach billing. Try again shortly." });
  }
}
