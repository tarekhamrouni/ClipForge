// One day in Budapest. Existing subscriptions retain the price agreed at checkout.
const starts = Date.parse("2026-12-14T00:00:00+01:00");
export const offerEnds = Date.parse("2026-12-15T00:00:00+01:00");
export function promotion(now = Date.now()) {
  return now >= starts && now < offerEnds;
}
