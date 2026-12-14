import { useEffect, useState } from "react";
import { offerEnds, promotion } from "./pricing";

export function MonthlyPrice({ note = false }: { note?: boolean }) {
  const [offer, setOffer] = useState(() => promotion());
  useEffect(() => {
    if (!offer) return;
    const refresh = () => setOffer(promotion());
    const timer = setTimeout(refresh, Math.max(0, offerEnds - Date.now() + 50));
    window.addEventListener("focus", refresh);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("focus", refresh);
    };
  }, [offer]);
  if (note) return offer ? <small>Start checkout by Dec 14, 11:59 PM CET. Keep $1/month until canceled.</small> : null;
  return offer ? "$1" : "$10";
}
