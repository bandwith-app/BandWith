// RevenueCat REST API v2, read only (paid plans L7b): what the webhook needs
// to apply a TRANSFER (billing.ts transferEvents). The key is a v2 secret
// key with "Customer information: Read only" (REVENUECAT_API_KEY); the
// project id comes from REVENUECAT_PROJECT_ID (the key cannot list projects).
// Every failure says which setting to look at, in the function's logs.
import type { RcApi, RcSubscription } from "./billing.ts";

const BASE = "https://api.revenuecat.com/v2";
type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);

function hint(status: number, what: string): string {
  if (status === 401) return "REVENUECAT_API_KEY is not a valid v2 secret key";
  if (status === 403) return `REVENUECAT_API_KEY has no permission for ${what}, or belongs to another project than REVENUECAT_PROJECT_ID`;
  if (status === 404) return "not found: check REVENUECAT_PROJECT_ID (and the customer id)";
  if (status === 429) return "rate limited: RevenueCat will resend the webhook";
  return "RevenueCat answered with an error";
}

export function revenueCatApi(key: string, project: string): RcApi {
  const root = `${BASE}/projects/${encodeURIComponent(project)}`;
  const products = new Map<string, string | null>();

  async function get(url: string, what: string): Promise<Obj> {
    const res = await fetch(url, { headers: { Authorization: `Bearer ${key}`, Accept: "application/json" } });
    let body: unknown = null;
    try {
      body = await res.json();
    } catch { /* no body */ }
    if (!res.ok) {
      const type = isObj(body) && typeof body.type === "string" ? ` ${body.type}` : "";
      const message = isObj(body) && typeof body.message === "string" ? ` (${body.message})` : "";
      throw new Error(`RevenueCat ${res.status}${type} on ${what}: ${hint(res.status, what)}${message}`);
    }
    return isObj(body) ? body : {};
  }

  /** Every item of a list, following next_page (a few pages at most). */
  async function list(path: string, what: string): Promise<Obj[]> {
    const items: Obj[] = [];
    let url: string | null = `${root}${path}`;
    for (let page = 0; url && page < 5; page++) {
      const body = await get(url, what);
      if (Array.isArray(body.items)) items.push(...body.items.filter(isObj));
      const next = typeof body.next_page === "string" && body.next_page ? body.next_page : null;
      url = next ? (next.startsWith("http") ? next : `https://api.revenuecat.com${next.startsWith("/v2") ? "" : "/v2"}${next}`) : null;
    }
    return items;
  }

  /** The store id of an entitlement's product, when the subscription carries it. */
  function fromEntitlements(sub: RcSubscription): string | null {
    const ents = isObj(sub.entitlements) && Array.isArray(sub.entitlements.items) ? sub.entitlements.items : [];
    for (const ent of ents) {
      const prods = isObj(ent) && isObj(ent.products) && Array.isArray(ent.products.items) ? ent.products.items : [];
      for (const p of prods) {
        if (isObj(p) && p.id === sub.product_id && typeof p.store_identifier === "string" && p.store_identifier) return p.store_identifier;
      }
    }
    return null;
  }

  return {
    async subscriptions(customerId) {
      const items = await list(`/customers/${encodeURIComponent(customerId)}/subscriptions`, "the customer's subscriptions (Customer information: Read)");
      return items.map((s) => ({
        id: String(s.id ?? ""),
        product_id: typeof s.product_id === "string" ? s.product_id : null,
        status: String(s.status ?? ""),
        auto_renewal_status: typeof s.auto_renewal_status === "string" ? s.auto_renewal_status : null,
        current_period_ends_at: typeof s.current_period_ends_at === "number" ? s.current_period_ends_at : null,
        store: String(s.store ?? ""),
        environment: typeof s.environment === "string" ? s.environment : null,
        store_subscription_identifier: typeof s.store_subscription_identifier === "string" ? s.store_subscription_identifier : null,
        entitlements: s.entitlements,
      })).filter((s) => s.id);
    },
    async attributes(customerId) {
      const items = await list(`/customers/${encodeURIComponent(customerId)}/attributes`, "the customer's attributes (Customer information: Read)");
      const out: Record<string, string> = {};
      for (const a of items) if (typeof a.name === "string" && typeof a.value === "string") out[a.name] = a.value;
      return out;
    },
    async storeIdentifier(sub) {
      const pid = sub.product_id;
      if (!pid) return null;
      const known = fromEntitlements(sub);
      if (known) return known;
      if (!products.has(pid)) {
        const p = await get(`${root}/products/${encodeURIComponent(pid)}`, "products (Project configuration → Products: Read)");
        products.set(pid, typeof p.store_identifier === "string" && p.store_identifier ? p.store_identifier : null);
      }
      return products.get(pid) ?? null;
    },
  };
}
