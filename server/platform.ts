export type Settings = Record<string, string | undefined>;
export type ApiRequest = {
  method?: string;
  url?: string;
  headers: { authorization?: string; "x-clipforge-confirm"?: string | string[] };
};
export type ApiResponse = {
  statusCode: number;
  setHeader: (key: string, value: string) => void;
  end: (body: string) => void;
};

// Keep bindings request-local. A preview must never fall back to a live key.
export function pages(handler: (req: ApiRequest, res: ApiResponse, settings: Settings) => Promise<void>) {
  return async ({ request, env }: { request: Request; env: Settings }) => {
    const production = env.APP_ENV === "production";
    const site = new URL(request.url);
    const settings: Settings = {
      APP_ENV: production ? "production" : "preview",
      APP_URL: production && ["cutflint.com", "www.cutflint.com"].includes(site.hostname)
        ? "https://cutflint.com"
        : env.APP_URL || site.origin,
      STRIPE_SECRET_KEY: production ? env.STRIPE_SECRET_KEY : undefined,
      STRIPE_PRICE_ID: env.STRIPE_PRICE_ID,
      STRIPE_AUTOMATIC_TAX: env.STRIPE_AUTOMATIC_TAX,
      STRIPE_PRODUCT_ID: env.STRIPE_PRODUCT_ID,
      STRIPE_PORTAL_CONFIGURATION_ID: env.STRIPE_PORTAL_CONFIGURATION_ID,
      SUPABASE_SECRET_KEY: production ? env.SUPABASE_SECRET_KEY : undefined,
      NEXT_PUBLIC_SUPABASE_URL: env.NEXT_PUBLIC_SUPABASE_URL,
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    };
    if (
      production &&
      settings.STRIPE_SECRET_KEY &&
      !/^(sk|rk)_live_/.test(settings.STRIPE_SECRET_KEY.trim())
    ) {
      return Response.json(
        { error: "Production billing needs a live Stripe key." },
        { status: 503, headers: { "Cache-Control": "no-store" } },
      );
    }
    const headers = new Headers();
    let body = "";
    const response: ApiResponse = {
      statusCode: 500,
      setHeader: (k, v) => headers.set(k, v),
      end: (value) => {
        body = value;
      },
    };
    await handler(
      {
        method: request.method,
        url: request.url,
        headers: {
          authorization: request.headers.get("authorization") ?? undefined,
          "x-clipforge-confirm": request.headers.get("x-clipforge-confirm") ?? undefined,
        },
      },
      response,
      settings,
    );
    return new Response(body, { status: response.statusCode, headers });
  };
}
