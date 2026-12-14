import { LifeBuoy, ShieldCheck, FileText, Receipt } from "lucide-react";
import "./info.css";
export const pages = [
  { path: "/support", title: "Support", icon: LifeBuoy },
  { path: "/privacy", title: "Privacy Policy", icon: ShieldCheck },
  { path: "/terms", title: "Terms of Service", icon: FileText },
  { path: "/refunds", title: "Refunds & cancellation", icon: Receipt },
];
export const current = pages.find((page) => page.path === location.pathname.replace(/\/$/, ""));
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
