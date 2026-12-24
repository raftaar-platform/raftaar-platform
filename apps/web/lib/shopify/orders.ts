/**
 * Shopify orders → Raftaar bookings (T-303 Shopify, slice 2). Pure mapping plus the two Admin
 * GraphQL calls we need (read open unfulfilled orders, send tracking back as a fulfillment).
 */
import { SHOPIFY_API_VERSION } from "./oauth";

export interface ShopifyOrder {
  readonly id: string; // gid://shopify/Order/123
  readonly name: string; // #1001
  readonly createdAt: string;
  readonly totalMinor: number;
  readonly cod: boolean;
  /** Cash to collect in paisa: what is still owed on a COD order, else 0. */
  readonly codMinor: number;
  readonly email: string | null;
  readonly grams: number;
  readonly receiver: {
    readonly name: string;
    readonly phone: string;
    readonly address: string;
    readonly city: string;
  };
  readonly fulfillmentOrderIds: readonly string[];
}

/** Numeric id from a Shopify GID. */
export const orderNumber = (gid: string): string => /\/(\d+)$/.exec(gid)?.[1] ?? "";

/** Our idempotency key for an order: booking twice returns the same parcel. */
export const bookingKey = (gid: string): string => `shopify-${orderNumber(gid)}`;

/** 0300-1234567, 923001234567, +92 300 1234567 → +923001234567. */
export function pkPhone(raw: string): string {
  let d = raw.replace(/\D+/g, "");
  if (d.startsWith("0092")) d = d.slice(2);
  if (d.length === 11 && d.startsWith("0")) d = `92${d.slice(1)}`;
  if (d.length === 10 && d.startsWith("3")) d = `92${d}`;
  return `+${d}`;
}

/** Cash on delivery when the store's payment method says so (Shopify's manual COD method). */
export const isCod = (gateways: readonly string[]): boolean =>
  gateways.some((g) => /cash on delivery|\bcod\b/i.test(g));

interface RawOrder {
  id: string;
  name: string;
  createdAt: string;
  email: string | null;
  totalWeight: number | string | null;
  paymentGatewayNames: string[];
  totalOutstandingSet?: { shopMoney: { amount: string } } | null;
  totalPriceSet: { shopMoney: { amount: string } };
  shippingAddress: {
    name: string | null;
    phone: string | null;
    address1: string | null;
    address2: string | null;
    city: string | null;
  } | null;
  fulfillmentOrders: { nodes: { id: string; status: string }[] };
}

/** One order from the Admin API answer; COD collects what is still owed. */
export function parseOrder(o: RawOrder, defaultGrams = 500): ShopifyOrder {
  const a = o.shippingAddress;
  const cod = isCod(o.paymentGatewayNames);
  const owed = Number(o.totalOutstandingSet?.shopMoney.amount ?? o.totalPriceSet.shopMoney.amount);
  const grams = Number(o.totalWeight ?? 0);
  return {
    id: o.id,
    name: o.name,
    createdAt: o.createdAt,
    totalMinor: Math.round(Number(o.totalPriceSet.shopMoney.amount) * 100),
    cod,
    codMinor: cod ? Math.max(0, Math.round(owed * 100)) : 0,
    email: o.email,
    grams: Math.max(1, Math.min(30000, grams > 0 ? Math.round(grams) : defaultGrams)),
    receiver: {
      name: (a?.name ?? "").trim(),
      phone: pkPhone(a?.phone ?? ""),
      address: [a?.address1, a?.address2].filter(Boolean).join(", "),
      city: (a?.city ?? "").trim(),
    },
    fulfillmentOrderIds: o.fulfillmentOrders.nodes
      .filter((f) => f.status === "OPEN" || f.status === "IN_PROGRESS")
      .map((f) => f.id),
  };
}

const ORDERS = `query Orders($q: String!) {
  orders(first: 25, sortKey: CREATED_AT, reverse: true, query: $q) {
    nodes {
      id name createdAt email totalWeight paymentGatewayNames
      totalPriceSet { shopMoney { amount } }
      totalOutstandingSet { shopMoney { amount } }
      shippingAddress { name phone address1 address2 city }
      fulfillmentOrders(first: 5) { nodes { id status } }
    }
  }
}`;

const FULFIL = `mutation Fulfil($f: FulfillmentInput!) {
  fulfillmentCreate(fulfillment: $f) { fulfillment { id } userErrors { message } }
}`;

async function gql<T>(shop: string, token: string, query: string, variables: unknown): Promise<T> {
  const r = await fetch(`https://${shop}/admin/api/${SHOPIFY_API_VERSION}/graphql.json`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Shopify-Access-Token": token },
    body: JSON.stringify({ query, variables }),
  });
  if (!r.ok) throw new Error(`SHOPIFY_HTTP_${r.status}`);
  const j = (await r.json()) as { data?: T; errors?: unknown };
  if (!j.data) throw new Error("SHOPIFY_ERROR");
  return j.data;
}

/** Open orders not yet fulfilled, newest first (up to 25). */
export async function openOrders(shop: string, token: string): Promise<ShopifyOrder[]> {
  const d = await gql<{ orders: { nodes: RawOrder[] } }>(shop, token, ORDERS, {
    q: "status:open fulfillment_status:unfulfilled",
  });
  return d.orders.nodes.map((o) => parseOrder(o));
}

/** Mark the order shipped in Shopify with our tracking number and link (customer is notified). */
export async function sendTracking(
  shop: string,
  token: string,
  fulfillmentOrderIds: readonly string[],
  awb: string,
): Promise<boolean> {
  if (fulfillmentOrderIds.length === 0) return false;
  const d = await gql<{ fulfillmentCreate: { userErrors: { message: string }[] } }>(
    shop,
    token,
    FULFIL,
    {
      f: {
        lineItemsByFulfillmentOrder: fulfillmentOrderIds.map((id) => ({ fulfillmentOrderId: id })),
        notifyCustomer: true,
        trackingInfo: {
          company: "Raftaar Express",
          number: awb,
          url: `https://raftaarexpress.pk/track?awb=${awb}`,
        },
      },
    },
  );
  return d.fulfillmentCreate.userErrors.length === 0;
}
