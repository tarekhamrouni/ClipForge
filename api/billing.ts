import type { IncomingMessage, ServerResponse } from "node:http";
import Stripe from "stripe";
import { createClient } from "@supabase/supabase-js";
import { defaultUrl, defaultKey } from "../src/publicConfig.js";
import type { ApiRequest, ApiResponse, Settings } from "../server/platform.js";

import { offerEnds, promotion } from "../src/pricing.js";
const promoPrice = "price_1UmO7vGkx2jIQTNxxLXdRGKb";
const promoProduct = "prod_Vo08wcYTKAAZuG";
const livePrice = "price_1UmNxqGkx2jIQTNxhqBnDlHJ";
const liveProduct = "prod_Vnzx1TkH0mJI4y";
const previousPrice = "price_1UlzHAGkx2jIQTNxWiWsqG7F";
const previousProduct = "prod_VnY51VDNv6n7CX";
const livePortal = "bpc_1UlydoGkx2jIQTNxu7bfPmWB";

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
        item.price.unit_amount === (price === promoPrice ? 100 : 1000) &&
        item.price.recurring?.interval === "month" &&
        item.price.recurring.interval_count === 1,
    )
  );
}
export default async function billing(req: IncomingMessage, res: ServerResponse) {
  return handleBilling(req, res, process.env);
}
export async function handleBilling(req: ApiRequest, res: ApiResponse, settings: Settings) {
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
  } = settings;
  const key = STRIPE_SECRET_KEY?.trim();
  const live = /^(sk|rk)_live_/.test(key || "");
  const production =
    (settings.APP_ENV ?? VERCEL_ENV) === "production" || (!settings.APP_ENV && !VERCEL_ENV && live);
  const configuredPrice = STRIPE_PRICE_ID?.trim();
  // Production live checkout always uses CutFlint, including on hosts with stale bindings.
  const catalog = [
    { price: livePrice, product: liveProduct },
    { price: promoPrice, product: promoProduct },
    { price: previousPrice, product: previousProduct },
  ];
  const useLive = production && live;
  const price = useLive ? (promotion() ? promoPrice : livePrice) : configuredPrice;
  const product = catalog.find((p) => p.price === price)?.product ?? STRIPE_PRODUCT_ID?.trim();
  const site =
    APP_URL?.trim() ||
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
    function unavailable(reason: string) {
      if (manual && action === "status") return membership();
      return reply(503, { error: "Billing unavailable. " + reason + " Free editing is available." });
    }
    if (!key) return unavailable("The deployment is missing the Stripe server key.");
    if (key.startsWith("pk_"))
      return unavailable("A Stripe publishable key was configured instead of a server key.");
    if (!/^(sk|rk)_(live|test)_\S+$/.test(key))
      return unavailable("The Stripe server key format is invalid.");
    if (!price) return unavailable("The subscription price is missing.");
    if (catalog.some((p) => p.price === price) && !live) return unavailable("The live plan requires a live Stripe server key.");
    const readOnly = action === "status" || action === "details";
    if (!readOnly && !site) return unavailable("The billing return URL is missing.");
    const origin = readOnly ? "" : new URL(site!).origin;
    const stripe = new Stripe(key, { maxNetworkRetries: 1, timeout: 9000 });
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
    const plans = useLive ? catalog : [{ price, product }];
    const accepts = (id: string) => plans.some((p) => p.price === id);
    const subs = (
      await stripe.subscriptions.list({ customer: customerId, status: "all", limit: 100 })
    ).data.filter((s) => s.metadata.clipforge_uid === uid && s.items.data.some((i) => accepts(i.price.id)));
    const paid = subs.find((s) => plans.some((p) => premiumActive(s, uid, p.price, p.product)));
    const premium = !!paid;
    const current =
      paid ??
      subs.find((s) => !["canceled", "incomplete_expired"].includes(s.status));
    const manage = !!current;
    if (action === "status") return membership(premium, manage);
    const item = current?.items.data.find((i) => accepts(i.price.id));
    const periodEnd = item?.current_period_end;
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
              monthlyCents: item?.price.unit_amount,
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
      const configuration =
        STRIPE_PORTAL_CONFIGURATION_ID?.trim() ||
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
      plan.unit_amount !== (price === promoPrice ? 100 : 1000) ||
      plan.currency !== "usd" ||
      plan.recurring?.interval !== "month" ||
      plan.recurring.interval_count !== 1 ||
      plan.recurring.usage_type !== "licensed"
    )
      return reply(503, { error: "The monthly plan is unavailable. Please try later." });
    const pending = await stripe.checkout.sessions.list({ customer: customerId, status: "open", limit: 20 });
    const matching = pending.data.filter(
      (s) => s.metadata?.clipforge_uid === uid && accepts(s.metadata.price),
    );
    const success_url = origin + "/?billing=success";
    const cancel_url = origin + "/?billing=cancel";
    const automaticTax = settings.STRIPE_AUTOMATIC_TAX === "true";
    const reusable = (session: Stripe.Checkout.Session) =>
      session.metadata?.price === price &&
      session.success_url === success_url &&
      session.cancel_url === cancel_url &&
      !!session.automatic_tax?.enabled === automaticTax;
    // A session opened before migration still points at the old deployment.
    // Retire it before offering a second payable subscription link.
    for (const s of matching) {
      if (!reusable(s)) await stripe.checkout.sessions.expire(s.id);
    }
    const existing = matching.find(reusable);
    if (existing?.url) return reply(200, { url: existing.url });
    const session = await stripe.checkout.sessions.create(
      {
        mode: "subscription",
        // Stripe requires at least 30 minutes to complete an already opened checkout.
        ...(price === promoPrice
          ? { expires_at: Math.max(offerEnds / 1000, Math.floor(Date.now() / 1000) + 1860) }
          : {}),
        ...(automaticTax
          ? {
              automatic_tax: { enabled: true },
              billing_address_collection: "required" as const,
              customer_update: { address: "auto" as const },
            }
          : {}),
        customer: customerId,
        client_reference_id: uid,
        line_items: [{ price, quantity: 1 }],
        metadata: { clipforge_uid: uid, price },
        subscription_data: { metadata: { clipforge_uid: uid } },
        success_url,
        cancel_url,
      },
      {
        idempotencyKey: [
          "clipforge", uid, price, origin, ...(automaticTax ? ["tax"] : []), Math.floor(Date.now() / 60000),
        ].join("-"),
      },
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
