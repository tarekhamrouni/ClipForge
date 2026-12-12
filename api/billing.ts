import type { IncomingMessage, ServerResponse } from "node:http";
import Stripe from "stripe";
import { createClient } from "@supabase/supabase-js";
import { defaultUrl, defaultKey } from "../src/publicConfig.js";

const livePrice = "price_1UlzHAGkx2jIQTNxWiWsqG7F";
const liveProduct = "prod_VnY51VDNv6n7CX";
const livePortal = "bpc_1UlydoGkx2jIQTNxu7bfPmWB";

async function previewPrice(stripe: Stripe, create: boolean) {
  const lookup = "clipforge_test_usd_monthly_v1";
  const prices = await stripe.prices.list({ active: true, lookup_keys: [lookup], limit: 1 });
  const existing = prices.data[0];
  if (existing || !create) return existing?.id;
  const price = await stripe.prices.create(
    {
      lookup_key: lookup,
      currency: "usd",
      unit_amount: 1000,
      recurring: { interval: "month" },
      product_data: { name: "ClipForge Premium (test)" },
    },
    { idempotencyKey: lookup },
  );
  return price.id;
}

async function previewPortal(stripe: Stripe) {
  const tag = "clipforge_test_portal_v1";
  const configs = await stripe.billingPortal.configurations.list({ active: true, limit: 100 });
  const existing = configs.data.find((c) => c.metadata?.clipforge === tag);
  if (existing) return existing.id;
  const config = await stripe.billingPortal.configurations.create(
    {
      metadata: { clipforge: tag },
      business_profile: { headline: "ClipForge test billing" },
      features: {
        invoice_history: { enabled: true },
        payment_method_update: { enabled: true },
        subscription_cancel: { enabled: true, mode: "at_period_end" },
      },
    },
    { idempotencyKey: tag },
  );
  return config.id;
}

function matchesProduct(plan: Stripe.Price, expected?: string) {
  return !expected || (typeof plan.product === "string" ? plan.product : plan.product?.id) === expected;
}

export function premiumActive(
  sub: Pick<Stripe.Subscription, "status" | "items" | "pause_collection" | "metadata">,
  uid: string,
  price: string,
  product?: string,
) {
  return (
    sub.status === "active" &&
    !sub.pause_collection &&
    sub.metadata.clipforge_uid === uid &&
    sub.items.data.some(
      (item) =>
        item.price.id === price &&
        matchesProduct(item.price, product) &&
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
  if (
    req.method !== "POST" ||
    !action ||
    !["status", "checkout", "portal", "details", "cancel", "payment"].includes(action)
  )
    return reply(400, { error: "Invalid billing request." });
  const token = req.headers.authorization?.match(/^Bearer (\S+)$/)?.[1];
  if (!token) return reply(401, { error: "Please sign in first." });
  const {
    STRIPE_SECRET_KEY,
    STRIPE_PRICE_ID,
    STRIPE_PRODUCT_ID,
    STRIPE_PORTAL_CONFIGURATION_ID,
    APP_URL,
    VERCEL_ENV,
    VERCEL_PROJECT_PRODUCTION_URL,
    NEXT_PUBLIC_SUPABASE_URL: url,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: publishable,
  } = process.env;
  const preview = VERCEL_ENV === "preview";
  const key = (preview ? process.env.STRIPE_TEST_SECRET_KEY : STRIPE_SECRET_KEY)?.trim();
  const live = /^(sk|rk)_live_/.test(key || "");
  const production = VERCEL_ENV === "production" || (!VERCEL_ENV && live);
  const configuredPrice = STRIPE_PRICE_ID?.trim();
  // Older deployments pinned the product's 100 SEK default price.
  const normalPrice =
    production && (!configuredPrice || configuredPrice === "price_1UlwzAGkx2jIQTNxAPiq2LMx")
      ? livePrice
      : configuredPrice;
  const product = preview
    ? undefined
    : STRIPE_PRODUCT_ID?.trim() || (normalPrice === livePrice ? liveProduct : undefined);
  const previewHost = process.env.VERCEL_BRANCH_URL || process.env.VERCEL_URL;
  const site = preview
    ? previewHost
      ? "https://" + previewHost
      : undefined
    : APP_URL?.trim() ||
      (production ? "https://" + (VERCEL_PROJECT_PRODUCTION_URL || "clip-forge-self.vercel.app") : undefined);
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
    const grant = preview
      ? { data: null, error: null }
      : await supabase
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
    function unavailable(reason: string) {
      if (manual && action === "status") return membership();
      return reply(503, { error: "Billing unavailable. " + reason + " Free editing is available." });
    }
    if (preview && !/^(sk|rk)_test_\S+$/.test(key || ""))
      return unavailable("Set STRIPE_TEST_SECRET_KEY for this Vercel Preview and redeploy.");
    if (!key) return unavailable("The deployment is missing the Stripe server key.");
    if (key.startsWith("pk_"))
      return unavailable("A Stripe publishable key was configured instead of a server key.");
    if (!/^(sk|rk)_(live|test)_\S+$/.test(key))
      return unavailable("The Stripe server key format is invalid.");
    if (VERCEL_ENV === "production" && !live)
      return unavailable("Production requires a live Stripe server key.");
    if (!preview && normalPrice === livePrice && !live)
      return unavailable("The live plan requires a live Stripe server key.");
    const readOnly = action === "status" || action === "details";
    if (!readOnly && !site) return unavailable("The billing return URL is missing.");
    const origin = readOnly ? "" : new URL(site!).origin;
    const stripe = new Stripe(key, { maxNetworkRetries: 1, timeout: 9000 });
    const price = preview ? await previewPrice(stripe, action === "checkout") : normalPrice;
    if (preview) {
      if (!price && action === "status") return membership();
      if (!price && action === "details")
        return reply(200, { hasCustomer: false, subscription: null, invoices: [] });
    }
    if (!price) return unavailable("The subscription price is missing.");
    const matches = await stripe.customers.list({ email: user.email, limit: 100 });
    let customer = matches.data.find((c) => c.metadata.clipforge_uid === uid);
    // Keep membership linked to the Supabase ID if the billing email changes.
    if (!customer)
      customer = (
        await stripe.customers.search({ query: "metadata['clipforge_uid']:'" + uid + "'", limit: 1 })
      ).data[0];
    if (!customer && action === "status") return membership();
    if (customer && customer.metadata.clipforge_uid !== uid)
      return reply(403, { error: "Billing profile mismatch." });
    if (!customer && action === "details")
      return reply(200, { hasCustomer: false, subscription: null, invoices: [] });
    if (!customer && action !== "checkout") return reply(404, { error: "No billing profile found." });
    if (!customer)
      customer = await stripe.customers.create(
        { email: user.email, metadata: { clipforge_uid: uid } },
        { idempotencyKey: "clipforge-customer-" + uid },
      );
    const customerId = customer.id;
    const subs = (
      await stripe.subscriptions.list({ customer: customerId, price, status: "all", limit: 100 })
    ).data.filter((s) => s.metadata.clipforge_uid === uid);
    const premium = subs.some((s) => premiumActive(s, uid, price, product));
    const current =
      subs.find((s) => premiumActive(s, uid, price, product)) ??
      subs.find((s) => !["canceled", "incomplete_expired"].includes(s.status));
    const manage = !!current;
    if (action === "status") return membership(premium, manage);
    const periodEnd = current?.items.data.find((item) => item.price.id === price)?.current_period_end;
    const ending = !!(current?.cancel_at_period_end || current?.cancel_at);
    const canCancel = !!current && !ending && ["active", "trialing", "past_due"].includes(current.status);
    if (action === "details") {
      const invoices = await stripe.invoices
        .list({ customer: customerId, limit: 12 })
        .then((page) =>
          page.data
            .filter((i) => i.status && i.status !== "draft")
            .slice(0, 6)
            .map((i) => ({
              number: i.number,
              date: i.created,
              status: i.status,
              total: i.total,
              currency: i.currency,
              url: i.hosted_invoice_url,
              pdf: i.invoice_pdf,
            })),
        )
        .catch(() => null);
      return reply(200, {
        hasCustomer: true,
        subscription: current
          ? {
              status: current.pause_collection ? "paused" : current.status,
              ending,
              date: current.cancel_at ?? periodEnd ?? null,
              canCancel,
            }
          : null,
        invoices,
      });
    }
    if (action === "cancel" && !canCancel)
      return reply(409, { error: "This plan cannot be canceled again. Refresh billing." });
    if (action === "portal" || action === "payment" || manage) {
      const configuration = preview
        ? await previewPortal(stripe)
        : STRIPE_PORTAL_CONFIGURATION_ID?.trim() ||
          (production && /^(sk|rk)_live_/.test(key) ? livePortal : undefined);
      const return_url = origin + "/?billing=return";
      const flow =
        action === "cancel" && current
          ? { type: "subscription_cancel" as const, subscription_cancel: { subscription: current.id } }
          : action === "payment"
            ? { type: "payment_method_update" as const }
            : null;
      const portal = await stripe.billingPortal.sessions.create({
        ...(configuration ? { configuration } : {}),
        customer: customerId,
        return_url,
        ...(flow
          ? { flow_data: { ...flow, after_completion: { type: "redirect", redirect: { return_url } } } }
          : {}),
      });
      return reply(200, { url: portal.url });
    }
    const plan = await stripe.prices.retrieve(price);
    if (
      !plan.active ||
      !matchesProduct(plan, product) ||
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
  } catch (error) {
    if (manual && action === "status") return membership();
    if (error instanceof Error && error.name === "StripeAuthenticationError")
      return reply(503, { error: "Billing unavailable. Stripe rejected the server key." });
    if (error instanceof Error && error.name === "StripePermissionError")
      return reply(503, { error: "Billing unavailable. Stripe requires additional permissions." });
    return reply(502, { error: "Could not reach billing. Try again shortly." });
  }
}
