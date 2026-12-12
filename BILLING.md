# Enable accounts and Premium on Vercel

The free editor needs no account. Free exports contain a ClipForge watermark. Manual captions, subtitle import and all existing timeline tools remain available. Premium unlocks automatic speech transcription and clean exports for **USD 10 per month**.

## 1. Supabase Auth

Open [Authentication settings](https://supabase.com/dashboard/project/ugbxshtyxekgdudzgbpw/auth/url-configuration) for the supplied project. Set Site URL to the real HTTPS deployment origin. Allow the same URL with a trailing slash as a redirect. Add a development URL only if needed. Enable the Email provider and password recovery. In [Sign In / Providers](https://supabase.com/dashboard/project/ugbxshtyxekgdudzgbpw/auth/providers), turn off Confirm email and save changes. This project-wide setting lets new users sign in immediately without proving ownership of their address. Keep billing linked to the Supabase user ID. Set a minimum password length of eight or more in Supabase and configure production SMTP for reliable delivery.

The two public values supplied for this project are defaults in src/publicConfig.ts. The matching NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY variables override them on Vercel. Use the same values for build and runtime. [Supabase password storage](https://supabase.com/docs/guides/auth/password-security) uses salted bcrypt hashes. No password table, SQL migration or service-role key is needed. The SDK manages the signed-in session. Sign-out leaves local files in the browser. People sharing a browser profile can see local projects.

## 2. Stripe

Start in Stripe test mode. [Create a product](https://dashboard.stripe.com/test/products) named ClipForge Premium with a fixed recurring price of USD 10.00 every month, per unit. Copy its price ID. Configure the [customer portal](https://dashboard.stripe.com/test/settings/billing/portal) to permit subscription cancellation and payment method changes. Disable plan changes, quantity editing and trials for this offer.

## 3. Vercel environment

In the ClipForge project, add these environment variables to the intended deployment environment, then redeploy. Keep the Stripe secret only in the server environment. Never paste it into a chat, a Git commit or a public browser variable.

| Name | Value |
| --- | --- |
| STRIPE_SECRET_KEY | Stripe server secret from the same mode as the price |
| STRIPE_PRICE_ID | Monthly Stripe price ID beginning with price_ |
| APP_URL | Canonical HTTPS site origin including scheme, with no path |

The app redirects to Stripe-hosted [Checkout](https://docs.stripe.com/api/checkout/sessions/create) and the [billing portal](https://docs.stripe.com/api/billing_portal/sessions/create). Use separate test and live prices, keys and portal configurations. Plain Vite preview and the static Docker image do not run the billing function. Use a Vercel preview deployment with test variables or Vercel dev for payment testing.

## 4. Verify before launch

1. Open a private window. Export a free clip and check the watermark. Try automatic captions and choose Create account.
2. Check that signup immediately opens the signed-in account without an email link. Reload, select Upgrade and verify that Stripe shows USD 10 per month. Complete checkout in test mode. Test the cancel path separately.
3. On return, confirm the account shows Premium. Generate captions, export another clip and confirm that it has no watermark.
4. Use Manage subscription to cancel. A subscription scheduled to end stays active through the paid period. Once inactive, the next membership check should restore the free plan. Test password recovery and sign-out.
5. For launch, set the live Stripe key and live monthly price on Production and redeploy.

## How membership works

The Vercel function in api/billing.ts authenticates the user with [Supabase getUser](https://supabase.com/docs/reference/javascript/auth-getuser), matches Stripe customer metadata to the verified user ID and checks [subscriptions](https://docs.stripe.com/api/subscriptions/list) for the configured price and an active status. It reuses open checkout sessions, directs existing subscribers to the portal and accepts no client-selected price. No webhook or local membership table is required. Membership refreshes on sign-in, return, focus, periodically and before the gated actions. The return URL alone cannot grant Premium.

Membership verification runs on the server. Video processing, model inference and watermark drawing run on the client to keep footage private. A modified client can bypass local restrictions. For stronger protection of paid compute, move rendering and transcription to authenticated server workers. An unavailable billing provider cannot grant new access. Billing failures leave free tools available.
