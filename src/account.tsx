import { monthlyPrice } from "./pricing";
import { createClient, type Session } from "@supabase/supabase-js";
import { useEffect, useState } from "react";
import { create } from "zustand";
import { Crown, UserRound } from "lucide-react";
import { defaultKey, defaultUrl } from "./publicConfig";
import { Modal } from "./ui";
import { state, set } from "./model";
import { save } from "./storage";
import { Settings, type Destination } from "./Settings";
import { PurchaseTerms } from "./Policy";
const supabase = createClient(
  import.meta.env.NEXT_PUBLIC_SUPABASE_URL || defaultUrl,
  import.meta.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || defaultKey,
);
type View = "plans" | "login" | "signup" | "forgot" | "reset" | "account" | "billing" | null;
const initial = { manual: false, expiresAt: null, premium: false, manage: false, checking: false, issue: "" };
export const usePlan = create<{
  session: Session | null;
  view: View;
  afterLogin?: () => void;
  premium: boolean;
  manual: boolean;
  expiresAt: string | null;
  manage: boolean;
  checking: boolean;
  issue: string;
}>(() => ({ ...initial, session: null, view: null }));
export function showAccount(view: View) {
  if (view) set({ playing: false });
  const url = new URL(location.href);
  if (view === "account" || view === "billing") url.searchParams.set("settings", view);
  else if (!view) url.searchParams.delete("settings");
  if (url.href !== location.href) history.replaceState(history.state, "", url);
  usePlan.setState(view ? { view } : { view, afterLogin: undefined });
}
export function upgrade() {
  showAccount("plans");
}
const loadDetails = () => request("details");
async function request(action: Destination | "status" | "details") {
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session) throw Error("Sign in to continue.");
  const response = await fetch("/api/billing?action=" + action, {
    method: "POST",
    headers: { Authorization: "Bearer " + session.access_token },
    signal: AbortSignal.timeout(20000),
  });
  if (!response.headers.get("content-type")?.includes("application/json"))
    throw Error("The billing service is unavailable. Free editing is available.");
  const data = await response.json();
  if (!response.ok) {
    if (response.status >= 500)
      throw Error("We couldn’t reach billing. Try again shortly or contact support. You can still edit for free.");
    throw Error(data.error || "Could not verify subscription.");
  }
  return data;
}
let latest = 0;
export async function verify() {
  const id = usePlan.getState().session?.user.id;
  if (!id) return false;
  const seq = ++latest;
  usePlan.setState({ checking: true, issue: "" });
  try {
    const result = await request("status");
    if (latest !== seq || usePlan.getState().session?.user.id !== id) return false;
    const premium = result.premium === true;
    usePlan.setState({
      premium,
      manual: result.manual === true,
      expiresAt: result.expiresAt ?? null,
      manage: result.manage === true,
      checking: false,
    });
    return premium;
  } catch (e) {
    if (latest === seq)
      usePlan.setState({ ...initial, issue: e instanceof Error ? e.message : "Billing unavailable." });
    return false;
  }
}
export function AccountButton() {
  const { session, premium } = usePlan();
  return (
    <button
      type="button"
      className="quiet accountButton"
      onClick={() => showAccount(session ? "account" : "login")}
    >
      {premium ? <Crown size={15} /> : <UserRound size={15} />}
      {session ? (premium ? "Premium" : "Account") : "Log in"}
    </button>
  );
}
export function UpgradeButton() {
  const premium = usePlan((s) => s.premium);
  return premium ? null : (
    <button type="button" className="upgrade" onClick={upgrade}>
      <Crown size={15} />
      Upgrade
    </button>
  );
}
const titles = {
  login: "Log in",
  signup: "Create account",
  forgot: "Reset password",
  reset: "Choose a new password",
  account: "Your account",
  plans: "CutFlint Premium",
};
export function AccountDialog() {
  const { view, session, premium, manual, expiresAt, manage, checking, issue } = usePlan();
  const [busy, wait] = useState(false),
    [message, notify] = useState(""),
    [email, changeEmail] = useState("");
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const fragment = new URLSearchParams(location.hash.slice(1));
    const expired = [fragment, params].some(
      (values) => values.get("error_code") === "otp_expired" || values.get("error") === "access_denied",
    );
    if (expired || params.get("recover") === "1") {
      history.replaceState(null, "", location.pathname);
      showAccount("forgot");
      if (expired) notify("That link is invalid or has expired. Request a new password reset link.");
    }
    const billing = params.get("billing");
    const target = billing ? "billing" : params.get("settings");
    if (billing) history.replaceState(null, "", location.pathname);
    if (target === "billing" || target === "account") showAccount(target);
    let retry = 0;
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, next) => {
      const prev = usePlan.getState();
      if (prev.session?.user.id !== next?.user.id) {
        latest++;
        usePlan.setState(initial);
      }
      usePlan.setState({ session: next });
      if (event === "PASSWORD_RECOVERY") {
        usePlan.setState({ afterLogin: undefined });
        showAccount("reset");
      } else if (next && prev.afterLogin) {
        showAccount(null);
        prev.afterLogin();
      }
      else if (event === "SIGNED_IN" && ["login", "signup"].includes(prev.view || ""))
        showAccount(
          new URLSearchParams(location.search).get("settings") === "account" ? "account" : "billing",
        );
      if (!next && (prev.view === "account" || prev.view === "billing")) showAccount("login");
      if (next && (prev.session?.user.id !== next.user.id || event === "INITIAL_SESSION")) {
        window.setTimeout(() => void verify(), 0);
        if (billing === "success")
          retry = window.setTimeout(() => {
            if (!usePlan.getState().premium) void verify();
          }, 3500);
      }
    });
    const refresh = () => {
      if (usePlan.getState().session && !usePlan.getState().checking) void verify();
    };
    const timer = window.setInterval(refresh, 300000);
    window.addEventListener("focus", refresh);
    return () => {
      subscription.unsubscribe();
      clearInterval(timer);
      clearTimeout(retry);
      window.removeEventListener("focus", refresh);
    };
  }, []);
  useEffect(() => {
    if (!manual || !expiresAt) return;
    const delay = Date.parse(expiresAt) - Date.now();
    if (delay > 2147483000) return;
    const timer = setTimeout(() => void verify(), Math.max(500, delay + 250));
    return () => clearTimeout(timer);
  }, [manual, expiresAt]);
  if (!view) return null;
  const mode = view;
  const editing = !!usePlan.getState().afterLogin;
  function go(v: View) {
    notify("");
    showAccount(v);
  }
  async function run(fn: () => Promise<void>) {
    wait(true);
    notify("");
    try {
      await fn();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Please try again.");
    } finally {
      wait(false);
    }
  }
  async function billing(action: Destination) {
    if (sessionStorage.getItem("current") === state().p.id) await save(state().p);
    const result = await request(action);
    if (!result.url) throw Error("Could not open Stripe.");
    location.assign(result.url);
  }
  async function submit(form: HTMLFormElement) {
    const password = String(new FormData(form).get("password") || "");
    const redirect = location.origin + "/";
    if (mode === "forgot") {
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: redirect });
      if (error) throw error;
      notify("If an account exists, check your inbox and spam folder for a password reset link.");
    } else if (mode === "reset") {
      if (new FormData(form).get("confirm") !== password) throw Error("Passwords must match.");
      const { error } = await supabase.auth.updateUser({ password });
      if (error) throw error;
      go("account");
      notify("Password updated.");
    } else if (mode === "signup") {
      const { data, error } = await supabase.auth.signUp({ email: email.trim(), password });
      if (error) throw error;
      if (!data.session) {
        go("login");
        notify("Automatic sign-in is unavailable. This project still requires email confirmation.");
        return;
      }
      usePlan.setState({ session: data.session });
      if (editing) return;
      go("billing");
      notify("Account created. You are signed in.");
    } else {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw error;
      if (editing) return;
      go(new URLSearchParams(location.search).get("settings") === "account" ? "account" : "billing");
    }
  }
  if (view === "account" || view === "billing") {
    if (!session) return null;
    return (
      <Settings
        key={session.user.id}
        user={session.user}
        page={view}
        premium={premium}
        manual={manual}
        expiresAt={expiresAt}
        manage={manage}
        checking={checking}
        issue={issue}
        busy={busy}
        message={message}
        go={go}
        load={loadDetails}
        refresh={() => {
          notify("");
          void verify();
        }}
        open={(target) => void run(() => billing(target))}
        remove={(password) =>
          void run(async () => {
            const { data, error } = await supabase.auth.signInWithPassword({
              email: session.user.email || "",
              password,
            });
            if (error || !data.session || data.user.id !== session.user.id)
              throw Error("Could not verify your password. Please try again.");
            const result = await fetch("/api/account", {
              method: "DELETE",
              headers: {
                Authorization: "Bearer " + data.session.access_token,
                "X-ClipForge-Confirm": "DELETE",
              },
              signal: AbortSignal.timeout(45000),
            });
            const body = await result.json();
            if (!result.ok || body.deleted !== true)
              throw Error(body.error || "Could not confirm account deletion. Contact support.");
            await supabase.auth.signOut({ scope: "local" });
            latest++;
            usePlan.setState({ ...initial, session: null });
            changeEmail("");
            go("login");
            notify("Account deleted. Local projects remain in this browser.");
          })
        }
        update={(values) =>
          void run(async () => {
            const { error } = await supabase.auth.updateUser(values);
            if (error) throw error;
            notify(values.password ? "Password updated." : "Profile saved.");
          })
        }
        logout={() =>
          void run(async () => {
            const { error } = await supabase.auth.signOut({ scope: "local" });
            if (error) throw error;
            changeEmail("");
            go(null);
          })
        }
      />
    );
  }
  return (
    <Modal title={titles[view]} close={() => go(null)}>
      <fieldset disabled={busy} className="auth">
        {view === "plans" ? (
          <>
            {session && (
              <p className="identity">
                {session.user.email} · {premium ? "Premium" : "Free"}
              </p>
            )}
            <div className="offer">
              <Crown size={22} />
              <h3>{premium ? "Premium is active" : "Unlock Premium"}</h3>
              {manual ? (
                <strong>
                  Complimentary{" "}
                  <small>
                    {expiresAt ? "Until " + new Date(expiresAt).toLocaleString() : "Lifetime access"}
                  </small>
                </strong>
              ) : (
                <strong>
                  {manage ? "Monthly subscription" : <>{monthlyPrice} <small>USD / month</small></>}
                </strong>
              )}
              <p>Generate word-by-word AI captions and export up to 4K at 60 fps and 60 Mbps without a watermark.</p>
              <small>
                {manual
                  ? manage
                    ? "Manage your separate paid subscription below."
                    : "Your Premium access is free."
                  : "Monthly subscription. Renews automatically until canceled in the billing portal."}
              </small>
            </div>
            {issue && <p role="alert">{issue}</p>}
            {!session ? (
              <>
                <button type="button" className="primary wide" onClick={() => go("signup")}>
                  Create account
                </button>
                <button type="button" className="wide" onClick={() => go("login")}>
                  Log in
                </button>
              </>
            ) : (
              <>
                {(!manual || manage) && (
                  <button
                    type="button"
                    className="primary wide"
                    disabled={checking}
                    onClick={() =>
                      void run(async () => {
                        if (issue) {
                          await verify();
                          return;
                        }
                        await billing(manage ? "portal" : "checkout");
                      })
                    }
                  >
                    {checking
                      ? "Checking membership…"
                      : issue
                        ? "Retry billing"
                        : manage
                          ? "Manage subscription"
                          : <>Upgrade for {monthlyPrice}/month</>}
                  </button>
                )}
                {!manual && !manage && <PurchaseTerms />}
                <button type="button" className="wide quiet" onClick={() => go("billing")}>
                  View billing
                </button>
              </>
            )}
            {!premium && (
              <button type="button" className="wide quiet" onClick={() => go(null)}>
                Continue free
              </button>
            )}
          </>
        ) : (
          <form
            key={view}
            onSubmit={(e) => {
              e.preventDefault();
              const form = e.currentTarget;
              void run(() => submit(form));
            }}
          >
            {editing && (view === "login" || view === "signup") && (
              <p>Sign in or create a free account to edit. No payment required.</p>
            )}
            {view !== "reset" && (
              <label>
                Email address
                <input
                  required
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => changeEmail(e.target.value)}
                />
              </label>
            )}
            {view !== "forgot" && (
              <label>
                Password
                <input
                  required
                  name="password"
                  type="password"
                  minLength={view === "login" ? 1 : 8}
                  autoComplete={view === "login" ? "current-password" : "new-password"}
                />
              </label>
            )}
            {view === "reset" && (
              <label>
                Confirm password
                <input type="password" name="confirm" required minLength={8} autoComplete="new-password" />
              </label>
            )}
            {view === "signup" && (
              <small className="policyNote">
                Use at least eight characters. Creating an account is free. By signing up you agree to the{" "}
                <a href="/terms" target="_blank" rel="noreferrer">
                  terms
                </a>
                . Read the{" "}
                <a href="/privacy" target="_blank" rel="noreferrer">
                  privacy policy
                </a>
                .
              </small>
            )}
            <button type="submit" className="primary wide">
              {busy
                ? "Please wait…"
                : view === "forgot"
                  ? "Send reset link"
                  : view === "reset"
                    ? "Save password"
                    : titles[view]}
            </button>
            {view === "login" && (
              <button type="button" className="wide quiet" onClick={() => go("forgot")}>
                Forgot password?
              </button>
            )}
            {view !== "reset" && (
              <button
                type="button"
                className="wide"
                onClick={() => go(view === "login" ? "signup" : "login")}
              >
                {view === "login" ? "Create account" : "Back to login"}
              </button>
            )}
          </form>
        )}
        {message && <p role="status">{message}</p>}
        <small>Projects stay in this browser, including after logout.</small>
      </fieldset>
    </Modal>
  );
}
