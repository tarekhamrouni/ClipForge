import { monthlyPrice } from "./pricing";
import { ThemeButton } from "./ThemeButton";
import { useEffect, useState } from "react";
import { ArrowLeft, ArrowUpRight, Mail, LifeBuoy, ShieldCheck, FileText, Receipt } from "lucide-react";
import { Logo } from "./ui";
import "./info.css";

const email = "tarek.hamrouni@outlook.com";
const pages = [
  { path: "/support", title: "Support", icon: LifeBuoy },
  { path: "/privacy", title: "Privacy Policy", icon: ShieldCheck },
  { path: "/terms", title: "Terms of Service", icon: FileText },
  { path: "/refunds", title: "Refunds & cancellation", icon: Receipt },
];
const current = pages.find((page) => page.path === location.pathname.replace(/\/$/, ""));
export const isInfo = !!current;
export function PolicyLinks() {
  return (
    <div className="policyLinks">
      {pages.map((page) => (
        <a key={page.path} href={page.path}>
          {page.title}
        </a>
      ))}
    </div>
  );
}
export function PurchaseTerms() {
  return (
    <small className="policyNote">
      By subscribing, you agree to the{" "}
      <a href="/terms" target="_blank" rel="noreferrer">
        terms
      </a>
      . See{" "}
      <a href="/refunds" target="_blank" rel="noreferrer">
        refunds and cancellation
      </a>{" "}
      and our{" "}
      <a href="/privacy" target="_blank" rel="noreferrer">
        privacy policy
      </a>
      .
    </small>
  );
}
function Contact() {
  return <a href={"mailto:" + email}>{email}</a>;
}
function Support() {
  const [topic, choose] = useState("Editing and exports");
  return (
    <>
      <section className="contactCard">
        <h2>
          <Mail size={20} /> Email support
        </h2>
        <p>
          Choose a topic to open a draft in your email app, or write to <Contact />. Include your browser,
          device and what happened. For billing questions, include the invoice number if available.
        </p>
        <div className="row wrap">
          <select aria-label="Support topic" value={topic} onChange={(e) => choose(e.target.value)}>
            {[
              "Editing and exports",
              "Captions",
              "Sign-in and recovery",
              "Billing and cancellation",
              "Refund or withdrawal",
              "Privacy and deletion",
              "Accessibility",
            ].map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
          <a
            className="button primary"
            href={"mailto:" + email + "?subject=" + encodeURIComponent("CutFlint — " + topic)}
          >
            Compose email <ArrowUpRight size={16} />
          </a>
        </div>
        <small>Keep passwords, sign-in links, verification codes and card details private.</small>
      </section>
      <h2>Quick answers</h2>
      <details>
        <summary>How do I reset my password?</summary>
        <p>
          <a href="/?recover=1">Request a reset link</a> using your account email. Open the newest message and
          choose a new password. Check spam if it doesn’t arrive. If the link expires, request another one.
        </p>
      </details>
      <details>
        <summary>Where are my videos and backups?</summary>
        <p>
          Open My projects in the same browser profile and on the same device. Use Back up project to save a
          .cutflint file and Import project to restore it. Clearing site data can remove all local projects.
          Signing in on another device does not transfer them.
        </p>
      </details>
      <details>
        <summary>Why won’t my video import or export?</summary>
        <p>
          Use an up-to-date browser. Each source must be within 512 MiB and 30 minutes. Try an H.264 MP4 with
          AAC audio. If export fails, back up your project, close other tabs and try a lower resolution or
          WebM.
        </p>
      </details>
      <details>
        <summary>How do I fix captions or missing Premium access?</summary>
        <p>
          Sign in with the account you used at checkout, then select Refresh in{" "}
          <a href="/?settings=billing">Billing</a>. The first time you generate captions, the download can
          take a few minutes. If the words look wrong, select the spoken language and try again.
        </p>
      </details>
      <details>
        <summary>How do I cancel or find an invoice?</summary>
        <p>
          Open <a href="/?settings=billing">Billing</a> for invoices and payment methods. Select Cancel plan
          and confirm in Stripe. Check the end date after returning. See{" "}
          <a href="/refunds">refunds and cancellation</a> for other requests.
        </p>
      </details>
      <details>
        <summary>How do I delete my account?</summary>
        <p>
          Once any subscription has ended, open <a href="/?settings=account">Account settings</a> and select
          Delete account. Contact us for help if you can’t sign in or need earlier deletion. Delete local
          projects separately in My projects.
        </p>
      </details>
    </>
  );
}
function Privacy() {
  return (
    <>
      <p>
        CutFlint processes your account and billing information to provide the editor and Premium. Contact
        the operator at <Contact /> for privacy questions and requests.
      </p>
      <h2>Media and browser storage</h2>
      <p>
        Editing, rendering and automatic transcription run on your device. The editor downloads the speech
        model and keeps imported media and project data in browser storage. We do not upload footage for
        editing or train a model on it. If you send material to support, it is included in your
        correspondence.
      </p>
      <p>
        We use browser storage for login sessions, workspace preferences and projects. Projects remain
        accessible to people using the same browser profile after logout or account deletion. Back up your
        work before removing projects or clearing site data.
      </p>
      <h2>Accounts, payments and support</h2>
      <p>
        Supabase handles email addresses, password authentication, optional display names, account identifiers
        and complimentary access. Stripe processes payment details, subscriptions, invoices and transaction
        records. CutFlint links the Stripe customer to your account ID and email. Card details go directly to
        Stripe.
      </p>
      <p>
        Cloudflare Pages and Vercel provide hosting for CutFlint and its billing API. Hosting and
        authentication providers may process network addresses, request times, device information and
        diagnostic logs. Our email provider processes the address and information you send when asking for
        help.
      </p>
      <h2>Why we process information</h2>
      <p>
        We use account and subscription data to provide the service you request, respond to support requests
        and perform our contract. We rely on legitimate interests for reliability, abuse prevention and
        resolving disputes, and on legal obligations for required records. We do not sell your information or
        use it for targeted advertising.
      </p>
      <h2>Storage and transfers</h2>
      <p>
        We keep profile information while your account exists. Local projects remain until removed or cleared
        by the browser. After deletion, billing records may remain with Stripe for accounting, fraud
        prevention or disputes. We keep support messages and logs as needed to resolve issues and meet legal
        obligations. Backups may persist until their normal replacement.
      </p>
      <p>
        Providers may process data outside your country. Where required, transfers need appropriate safeguards
        such as adequacy decisions or standard contractual clauses. Contact us for details. See the privacy
        notices of <a href="https://supabase.com/privacy">Supabase</a>,{" "}
        <a href="https://stripe.com/privacy">Stripe</a>,{" "}
        <a href="https://www.cloudflare.com/privacypolicy/">Cloudflare</a> and{" "}
        <a href="https://vercel.com/legal/privacy-policy">Vercel</a>.
      </p>
      <h2>Your choices</h2>
      <p>
        You can edit your profile or request deletion in <a href="/?settings=account">Account settings</a>.
        Depending on your location, you may request access, correction, erasure, restriction or portability,
        object to processing, withdraw consent where applicable or complain to your local data protection
        authority. Email <Contact />. We may need to verify your identity.
      </p>
    </>
  );
}
function Terms() {
  return (
    <>
      <p>
        These terms cover the CutFlint video editor and Premium membership. For service questions or consumer
        requests contact <Contact />. Use the service only if you can agree to these terms or have the
        necessary permission from a parent or guardian.
      </p>
      <h2>Editing and ownership</h2>
      <p>
        You retain your rights to your material. You are responsible for permission to use the footage, music,
        images and voices you import and publish. Use the editor lawfully and respect other people’s privacy
        and intellectual property. Do not interfere with the service or other accounts.
      </p>
      <h2>Accounts and projects</h2>
      <p>
        Use an email you control, protect your login and contact us about unauthorized activity. Projects are
        stored locally in the browser. Keep independent backups. Changing browser profiles, clearing site data
        or running out of storage can cause loss of work.
      </p>
      <h2>Free and Premium</h2>
      <p>
        Editing requires a free account. Free exports are limited to 480p, 30 fps and 10 Mbps and include a moving watermark. Premium adds automatic captions and watermark-free exports up to 4K, 60 fps and 60 Mbps. A paid
        subscription for new customers costs US {monthlyPrice} per month and renews automatically until canceled. Check the final currency,
        taxes and total in Stripe before subscribing. Complimentary access does not cancel a separate paid
        subscription.
      </p>
      <p>
        Manage payment details and cancellation in <a href="/?settings=billing">Billing</a>. The{" "}
        <a href="/refunds">refund and cancellation policy</a> explains end dates and refund requests. We may
        restrict paid features if payment fails or access expires.
      </p>
      <h2>Service limits and changes</h2>
      <p>
        Performance depends on the device, browser, codecs and media size. Check generated captions for errors
        and review exports before publishing. We may update features or suspend misuse to protect the service.
        We will give notice of material changes where required. Nothing here limits mandatory consumer rights
        or liability that cannot lawfully be excluded.
      </p>
      <h2>Closing your account</h2>
      <p>
        Cancel active subscriptions first. When billing has ended, you can delete your account in{" "}
        <a href="/?settings=account">Account settings</a>. For earlier closure or help with billing, contact
        support. See our <a href="/privacy">privacy policy</a> for how records are handled.
      </p>
    </>
  );
}
function Refunds() {
  return (
    <>
      <p>
        New subscriptions cost US {monthlyPrice} per month. Existing subscriptions renew at the rate agreed at checkout. Stripe shows the final amount and currency at checkout.
        Free editing does not require a subscription.
      </p>
      <h2>Stop future renewals</h2>
      <ol>
        <li>
          Sign in and open <a href="/?settings=billing">Billing</a>.
        </li>
        <li>Select Cancel plan, review the end date and confirm in Stripe.</li>
        <li>Return to CutFlint and refresh Billing to check the scheduled end date.</li>
      </ol>
      <p>
        Cancel before the next renewal to stop that charge. Access continues until the effective end date
        shown in Stripe. You can still edit on the free plan afterward. Closing the browser, signing out or
        removing local projects does not cancel a subscription.
      </p>
      <h2>Request a refund</h2>
      <p>
        Cancellation does not automatically refund previous payments. We review requests individually,
        including duplicate charges and service problems. Email <Contact /> with the account email, payment
        date and invoice number if available. Tell us what went wrong. Never include full card details.
      </p>
      <h2>Withdrawal and consumer rights</h2>
      <p>
        Mandatory rights apply regardless of this policy. For example, EU consumers generally have 14 days to
        withdraw from a distance service contract, subject to legal exceptions. If you requested immediate
        service, a proportional charge may apply where permitted by law.
      </p>
      <p>
        To exercise a withdrawal right, send a clear statement to <Contact /> before the applicable deadline.
        You can use this wording.
      </p>
      <blockquote>
        I withdraw from my CutFlint Premium contract. My name, account email, subscription date and today’s
        date are included below.
      </blockquote>
      <p>
        If you can’t access Billing, <a href="/support">contact support</a> promptly so we can help.
      </p>
    </>
  );
}
export function Info() {
  useEffect(() => {
    if (current) document.title = current.title + " · CutFlint";
  }, []);
  if (!current) return null;
  return (
    <main className="infoPage">
      <header className="row spread">
        <Logo />
        <span className="grow" />
        <ThemeButton />
        <a href="/" className="button quiet">
          <ArrowLeft size={15} />
          Back to CutFlint
        </a>
      </header>
      <div className="infoLayout">
        <nav aria-label="Help and policies">
          {pages.map(({ path, title, icon: Icon }) => (
            <a key={path} href={path} aria-current={current.path === path ? "page" : undefined}>
              <Icon size={17} />
              {title}
            </a>
          ))}
        </nav>
        <article>
          <h1>{current.title}</h1>
          {current.path !== "/support" && <small>Last updated December 13, 2026</small>}
          {current.path === "/support" ? (
            <Support />
          ) : current.path === "/terms" ? (
            <Terms />
          ) : current.path === "/refunds" ? (
            <Refunds />
          ) : (
            <Privacy />
          )}
        </article>
      </div>
    </main>
  );
}
