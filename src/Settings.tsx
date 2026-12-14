import { MonthlyPrice } from "./MonthlyPrice";
import { ThemeButton } from "./ThemeButton";
import { useEffect, useRef, useState } from "react";
import type { User } from "@supabase/supabase-js";
import {
  ArrowLeft,
  ArrowUpRight,
  CreditCard,
  Crown,
  Download,
  FileText,
  LogOut,
  RefreshCw,
  UserRound,
} from "lucide-react";
import { Logo } from "./ui";
import { PurchaseTerms } from "./Info";

export type Destination = "portal" | "checkout" | "payment" | "cancel";
type Invoice = {
  number: string | null;
  date: number;
  status: string;
  total: number;
  currency: string;
  url?: string;
  pdf?: string;
};
type Details = {
  hasCustomer: boolean;
  subscription: { monthlyCents?: number; status: string; ending: boolean; date: number | null; canCancel: boolean } | null;
  invoices: Invoice[] | null;
};
type Props = {
  user: User;
  page: "account" | "billing";
  premium: boolean;
  manual: boolean;
  expiresAt: string | null;
  manage: boolean;
  checking: boolean;
  issue: string;
  busy: boolean;
  message: string;
  go: (page: "account" | "billing" | null) => void;
  update: (values: { password?: string; data?: { display_name: string } }) => void;
  logout: () => void;
  remove: (password: string) => void;
  open: (target: Destination) => void;
  load: () => Promise<Details>;
  refresh: () => void;
};
const date = (seconds: number) =>
  new Date(seconds * 1000).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
function amount(i: Invoice) {
  const fmt = new Intl.NumberFormat(undefined, { style: "currency", currency: i.currency });
  return fmt.format(i.total / 10 ** (fmt.resolvedOptions().maximumFractionDigits ?? 2));
}
function Invoices({ items }: { items: Invoice[] | null }) {
  if (!items) return <p role="alert">Invoices couldn’t load. Refresh billing or open the Stripe portal.</p>;
  if (!items.length)
    return (
      <div className="cf-empty">
        <FileText size={22} /> Your invoices will appear here after your first bill.
      </div>
    );
  return (
    <ul className="cf-invoices">
      {items.map((i) => (
        <li key={i.number || i.date}>
          <div>
            <strong>{i.number || "Invoice"}</strong>
            <small>{date(i.date)}</small>
          </div>
          <span className="cf-badge">{i.status}</span>
          <b>{amount(i)}</b>
          <div className="row">
            {i.url && (
              <a className="button" href={i.url} target="_blank" rel="noreferrer">
                View <ArrowUpRight size={14} />
              </a>
            )}
            {i.pdf && (
              <a
                className="button"
                aria-label={"Download PDF " + i.number}
                href={i.pdf}
                target="_blank"
                rel="noreferrer"
              >
                <Download size={15} />
              </a>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}
function Billing(p: Props) {
  const [details, setDetails] = useState<Details>();
  const [error, setError] = useState("");
  const [revision, reload] = useState(0);
  const load = p.load;
  useEffect(() => {
    let active = true;
    setError("");
    setDetails(undefined);
    load()
      .then((data) => {
        if (active) setDetails(data);
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [load, revision, p.manage, p.premium]);
  const sub = details?.subscription;
  const label = sub?.ending ? "Ending" : sub?.status.replaceAll("_", " ");
  return (
    <>
      <div className="row spread">
        <h1>Billing</h1>
        <button
          type="button"
          onClick={() => {
            reload((n) => n + 1);
            p.refresh();
          }}
          disabled={p.checking}
        >
          <RefreshCw size={14} />
          Refresh
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      {p.manual && (
        <section>
          <h2>Complimentary Premium</h2>
          <p>
            {p.expiresAt ? "Access through " + new Date(p.expiresAt).toLocaleString() : "Lifetime access"} ·
            No charge
          </p>
          {sub && <small>Your paid subscription is separate from this grant.</small>}
        </section>
      )}
      {!details && !error && <p role="status">Loading billing…</p>}
      {details && (
        <>
          <section className="cf-plan">
            <div className="row spread wrap">
              <h2 className="row">
                <Crown size={19} />
                {sub ? "CutFlint Premium" : p.manual ? "No paid subscription" : "CutFlint Free"}
              </h2>
              {label && <span className="cf-badge">{label}</span>}
            </div>
            {sub ? (
              <>
                <h3>
                  ${(sub.monthlyCents ?? 1000) / 100} <small>USD / month</small>
                </h3>
                {sub.date && (
                  <p>
                    {sub.ending ? "Ends " : sub.status === "active" ? "Renews " : "Current period ends "}
                    {date(sub.date)}
                  </p>
                )}
                {["past_due", "unpaid", "incomplete"].includes(sub.status) && (
                  <p role="alert">Review your payment in Stripe to restore Premium access.</p>
                )}
                <div className="row wrap">
                  <button type="button" className="primary" onClick={() => p.open("portal")}>
                    Manage subscription <ArrowUpRight size={15} />
                  </button>
                  {sub.canCancel && (
                    <button type="button" className="cf-danger" onClick={() => p.open("cancel")}>
                      Cancel plan
                    </button>
                  )}
                </div>
                {sub.canCancel && <small>Review the end date and confirm cancellation in Stripe.</small>}
              </>
            ) : (
              !p.manual && (
                <>
                  <p>
                    Upgrade for automatic captions and watermark-free exports. Renews monthly until canceled.
                  </p>
                  <button
                    type="button"
                    disabled={p.checking || p.manage}
                    className="primary"
                    onClick={() => p.open("checkout")}
                  >
                    Upgrade for <MonthlyPrice />/month
                  </button>
                  <PurchaseTerms />
                </>
              )
            )}
          </section>
          {details.hasCustomer ? (
            <section className="row spread wrap">
              <div>
                <h2>Payment method</h2>
                <p>Choose how you pay for Premium.</p>
              </div>
              <button type="button" onClick={() => p.open("payment")}>
                <CreditCard size={16} />
                Update payment method
              </button>
            </section>
          ) : null}
          <section>
            <div className="row spread wrap">
              <h2>Recent invoices</h2>
              {details.hasCustomer ? (
                <button type="button" className="quiet" onClick={() => p.open("portal")}>
                  Billing portal <ArrowUpRight size={15} />
                </button>
              ) : null}
            </div>
            <Invoices items={details.invoices} />
          </section>
        </>
      )}
      {error && p.manage && (
        <button type="button" onClick={() => p.open("portal")}>
          Manage subscription
        </button>
      )}
    </>
  );
}
function RemoveAccount(p: Props) {
  const [confirm, show] = useState(false);
  return (
    <section className="removeAccount">
      <h2>Delete account</h2>
      <p>
        Deletion permanently removes your login, profile and complimentary access. Local projects and
        downloads stay on this device. Stripe may retain billing records.
      </p>
      {p.manage ? (
        <button type="button" onClick={() => p.go("billing")}>
          Review subscription before deleting
        </button>
      ) : !confirm ? (
        <button type="button" className="cf-danger" onClick={() => show(true)}>
          Delete account
        </button>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const f = e.currentTarget;
            const data = new FormData(f);
            if (data.get("confirm") === "DELETE") {
              p.remove(String(data.get("password")));
              f.reset();
            }
          }}
        >
          <p>
            This cannot be undone. Unfinished checkouts will close. A paid plan must end first. For earlier
            closure,{" "}
            <a className="helpLink" href="/support" target="_blank" rel="noreferrer">
              contact support
            </a>
            .
          </p>
          <label>
            Current password
            <input name="password" type="password" autoComplete="current-password" required />
          </label>
          <label>
            Type DELETE to confirm
            <input name="confirm" pattern="DELETE" autoComplete="off" required />
          </label>
          <div className="row wrap">
            <button type="button" onClick={() => show(false)}>
              Keep account
            </button>
            <button type="submit" className="cf-danger">
              Permanently delete account
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
export function Settings(p: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  useEffect(() => {
    ref.current?.scrollTo(0, 0);
  }, [p.page]);
  const name =
    typeof p.user.user_metadata?.display_name === "string" ? p.user.user_metadata.display_name : "";
  const [mismatch, setMismatch] = useState(false);
  return (
    <dialog
      ref={ref}
      aria-label="Settings"
      className="cf-settings"
      onCancel={(e) => {
        e.preventDefault();
        if (!p.busy) p.go(null);
      }}
    >
      <div className="cf-shell">
        <div className="row spread cf-top">
          <Logo disabled={p.busy} />
          <span className="grow" />
          <ThemeButton />
          <button type="button" className="quiet" disabled={p.busy} onClick={() => p.go(null)}>
            <ArrowLeft size={16} />
            Back to CutFlint
          </button>
        </div>
        <fieldset disabled={p.busy}>
          <nav aria-label="Settings">
            <button
              type="button"
              aria-current={p.page === "account" ? "page" : undefined}
              onClick={() => p.go("account")}
            >
              <UserRound size={17} />
              Account
            </button>
            <button
              type="button"
              aria-current={p.page === "billing" ? "page" : undefined}
              onClick={() => p.go("billing")}
            >
              <CreditCard size={17} />
              Billing
            </button>
            <button type="button" className="quiet" onClick={p.logout}>
              <LogOut size={16} />
              Log out
            </button>
          </nav>
          <div className="cf-content">
            {p.message && <p role="status">{p.message}</p>}
            {p.page === "billing" ? (
              <Billing {...p} />
            ) : (
              <>
                <h1>Account settings</h1>
                <section>
                  <div className="row cf-profile">
                    <span>{(name || p.user.email || "U").slice(0, 1).toUpperCase()}</span>
                    <div>
                      <h2>{name || "Your profile"}</h2>
                      <p>{p.user.email}</p>
                    </div>
                  </div>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      p.update({
                        data: { display_name: String(new FormData(e.currentTarget).get("name")).trim() },
                      });
                    }}
                  >
                    <label>
                      Display name
                      <input
                        name="name"
                        autoComplete="nickname"
                        defaultValue={name}
                        maxLength={70}
                        placeholder="Your name"
                      />
                    </label>
                    <button type="submit">Save changes</button>
                  </form>
                </section>
                <section className="row spread wrap">
                  <div>
                    <h2>
                      {p.issue
                        ? "Subscription"
                        : p.checking
                          ? "Checking membership…"
                          : p.premium
                            ? "CutFlint Premium"
                            : "CutFlint Free"}
                    </h2>
                    <p>View your plan, payments and invoices.</p>
                  </div>
                  <button type="button" className="primary" onClick={() => p.go("billing")}>
                    View billing <ArrowUpRight size={15} />
                  </button>
                </section>
                <section>
                  <h2>Change password</h2>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const form = e.currentTarget;
                      const data = new FormData(form);
                      const password = String(data.get("password"));
                      setMismatch(password !== data.get("confirm"));
                      if (password === data.get("confirm")) {
                        p.update({ password });
                        form.reset();
                      }
                    }}
                  >
                    <label>
                      New password
                      <input
                        type="password"
                        autoComplete="new-password"
                        name="password"
                        minLength={8}
                        required
                        placeholder="At least 8 characters"
                      />
                    </label>
                    <label>
                      Confirm password
                      <input
                        type="password"
                        autoComplete="new-password"
                        name="confirm"
                        minLength={8}
                        required
                      />
                    </label>
                    {mismatch && <p role="alert">Passwords must match.</p>}
                    <button type="submit">Update password</button>
                  </form>
                </section>
                <small>Projects stay in this browser when you log out.</small>
                <RemoveAccount {...p} />
              </>
            )}
            <a className="helpLink" href="/support" target="_blank" rel="noreferrer">
              Support and account help
            </a>
          </div>
        </fieldset>
      </div>
    </dialog>
  );
}
