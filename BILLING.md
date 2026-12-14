# Enable accounts and Premium on Cloudflare Pages

Editing requires a signed-in account. No payment is required for Free. Free exports have a moving CutFlint watermark and a maximum short edge of 720 pixels at up to 30 fps and 10 Mbps. Manual captions, subtitle import and all existing timeline tools remain available. Premium unlocks automatic speech transcription and clean exports for **USD 10 per month**.

## Stripe Tax for new subscriptions

Automatic tax is off by default. Check the product tax code, price tax behavior and active registrations in Stripe before enabling it. Set the server variable `STRIPE_AUTOMATIC_TAX=true` and redeploy to enable tax calculation for new checkout sessions. Checkout collects a billing address and saves it to the Stripe customer. The next checkout replaces an open session with different tax settings. Existing subscriptions are unchanged.

## 1. Supabase Auth

Open [Authentication settings](https://supabase.com/dashboard/project/ugbxshtyxekgdudzgbpw/auth/url-configuration) for the supplied project. Set Site URL to the real HTTPS deployment origin. Allow the same URL with a trailing slash as a redirect. Add a development URL only if needed. Enable the Email provider and password recovery. In [Sign In / Providers](https://supabase.com/dashboard/project/ugbxshtyxekgdudzgbpw/auth/providers), turn off Confirm email and save changes. This project-wide setting lets new users sign in immediately without proving ownership of their address. Keep billing linked to the Supabase user ID. Set a minimum password length of eight or more in Supabase and configure production SMTP for reliable delivery.

The two public values supplied for this project are defaults in src/publicConfig.ts. The matching NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY variables override them on Pages. Use the same values for build and runtime. [Supabase password storage](https://supabase.com/docs/guides/auth/password-security) uses salted bcrypt hashes. Supabase Auth needs no custom password table or service-role key. The SDK manages the signed-in session. Sign-out leaves local files in the browser. People sharing a browser profile can see local projects.

## Complimentary Premium by email

Run the [one-time SQL migration](supabase/migrations/202612120001_premium_grants.sql) in the [Supabase SQL Editor](https://supabase.com/dashboard/project/ugbxshtyxekgdudzgbpw/sql/new). Deploy the updated Pages function. No new environment variable or Stripe connection is needed for manual grants.

Ask the recipient to sign up first. If email confirmation is off, independently check the recipient and their account in Authentication → Users. A signup alone does not establish mailbox ownership. The database binds the email to the existing user ID. The stored email records the assignment address. Changing a login address later does not transfer access to another account.

In Table Editor → premium_grants insert a row with email, premium set to true and expires_at blank for lifetime or a future timestamp for temporary access. Leave user_id to the trigger. Alternatively, run this statement in SQL Editor. Replace the example address.

```sql
insert into public.premium_grants (email, premium, expires_at)
values ('creator@example.com', true, null)
on conflict (user_id) do update
set premium = true, expires_at = excluded.expires_at;
```

For 30 days, replace null with now() + interval '30 days'. To revoke, delete the row or switch premium to false. The account updates on refresh and before caption generation or export. Granting or revoking complimentary access leaves Stripe billing unchanged. Existing subscribers can still open their billing portal.

Only trusted database administrators should edit this table. The authenticated app can read only the current account's active grant fields. Anonymous users have no table access. Postgres enforces the expiration clock.

## 2. Stripe

Start in Stripe test mode. [Create a product](https://dashboard.stripe.com/test/products) named CutFlint Premium with a fixed recurring price of USD 10.00 every month, per unit. Copy its price ID. Configure the [customer portal](https://dashboard.stripe.com/test/settings/billing/portal) to permit subscription cancellation and payment method changes. Disable plan changes, quantity editing and trials for this offer.

## 3. Cloudflare Pages environment

In the CutFlint project, add these environment variables to the intended deployment environment, then redeploy. Keep the Stripe secret only in the server environment. Never paste it into a chat, a Git commit or a public browser variable.

| Name | Value |
| --- | --- |
| STRIPE_SECRET_KEY | Stripe server secret from the same mode as the price |
| SUPABASE_SECRET_KEY | Supabase server secret for account deletion only. Set it in Pages Production, never in the browser or a public variable. Redeploy after saving. |
| STRIPE_PRICE_ID | Live production always uses price_1UmNxqGkx2jIQTNxhqBnDlHJ. Use test prices only with isolated test environments. |
| STRIPE_PRODUCT_ID | Live production always checks against prod_Vnzx1TkH0mJI4y. |
| STRIPE_PORTAL_CONFIGURATION_ID | Optional override. Production uses bpc_1UlydoGkx2jIQTNxu7bfPmWB with live keys. Test environments use the Stripe default unless overridden. |
| APP_URL | Production billing on the custom domain returns to https://cutflint.com/. Set explicitly for previews or a preferred HTTPS domain. |

Manage subscription opens a customer-specific session. The [standalone login link](https://billing.stripe.com/p/login/eVqdR9fyye6R2Rzdvaak000) is available separately. The app redirects to Stripe-hosted [Checkout](https://docs.stripe.com/api/checkout/sessions/create) and the [billing portal](https://docs.stripe.com/api/billing_portal/sessions/create). Use separate test and live prices, keys and portal configurations. Plain Vite preview and the static Docker image do not run the billing function. Pages Preview has billing disabled. Verify subscription changes with the simulated Stripe tests before deployment.

## Account and billing pages

Open `/?settings=account` to update the display name or password and `/?settings=billing` to review access and the six most recent finalized invoices. The Stripe server key needs invoice read access and permission to create customer portal sessions. Enable cancellation and payment method updates on the configured portal. Stripe presents the final confirmation and determines the effective cancellation date. The app reloads membership on return. No additional Supabase tables are required.

## 4. Verify before launch

1. Open a private window and sign in to a free account. Export a free clip and check the watermark. Try automatic captions and choose Create account.
2. Check that signup immediately opens the signed-in account without an email link. Reload, select Upgrade and verify that Stripe shows USD 10 per month. Complete checkout in test mode. Test the cancel path separately.
3. On return, confirm the account shows Premium. Generate captions, export another clip and confirm that it has no watermark.
4. Use Manage subscription to cancel. A subscription scheduled to end stays active through the paid period. Once inactive, the next membership check should restore the free plan. Test password recovery and sign-out.
5. For launch, set STRIPE_SECRET_KEY on Production using a live Stripe server key, enable the live customer portal and redeploy.

## Account closure and recovery

The production-only account endpoint checks a fresh password sign-in, closes matching open Stripe checkouts and blocks removal until all subscriptions have ended. It deletes the authenticated Supabase user. The grants foreign key removes linked grants. Local projects remain in browser storage and Stripe billing records remain separate. For support requests verify ownership and billing status before acting. Never request a password or a recovery link.

Configure custom SMTP or a Send Email Hook. Check the production origin and redirect allowlist. Request a reset from /support using a dedicated account outside the Supabase team. Confirm delivery, set a new password and verify login with it. For deletion acceptance testing use a disposable account without a paid plan and verify the account is removed. Do not delete customer accounts for testing.

## How membership works

The Pages handler in api/billing.ts authenticates the user with [Supabase getUser](https://supabase.com/docs/reference/javascript/auth-getuser), matches Stripe customer metadata to the verified user ID and checks [subscriptions](https://docs.stripe.com/api/subscriptions/list) for the configured price and an active status. It reuses open checkout sessions, directs existing subscribers to the portal and accepts no client-selected price. The server combines the Stripe result with the optional Supabase grant. No webhook is required. Membership refreshes on sign-in, return, focus, periodically and before the gated actions. The return URL alone cannot grant Premium.

Membership verification runs on the server. Video processing, model inference and watermark drawing run on the client to keep footage private. A modified client can bypass local restrictions. For stronger protection of paid compute, move rendering and transcription to authenticated server workers. An unavailable billing provider cannot grant new access. Billing failures leave free tools available.
