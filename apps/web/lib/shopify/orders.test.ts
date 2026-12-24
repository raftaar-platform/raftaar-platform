import { describe, expect, it } from "vitest";
import { bookingKey, isCod, parseOrder, pkPhone } from "./orders";

const RAW = {
  id: "gid://shopify/Order/5551234",
  name: "#1001",
  createdAt: "2026-12-24T10:00:00Z",
  email: "buyer@example.test",
  totalWeight: 750,
  paymentGatewayNames: ["Cash on Delivery (COD)"],
  totalPriceSet: { shopMoney: { amount: "2500.00" } },
  totalOutstandingSet: { shopMoney: { amount: "2500.00" } },
  shippingAddress: {
    name: "Ali Khan",
    phone: "0300-1234567",
    address1: "House 5, Street 6",
    address2: "G-10/2",
    city: "Islamabad",
  },
  fulfillmentOrders: {
    nodes: [
      { id: "gid://shopify/FulfillmentOrder/1", status: "OPEN" },
      { id: "gid://shopify/FulfillmentOrder/2", status: "CLOSED" },
    ],
  },
};

describe("Shopify orders", () => {
  it("maps an order to a booking", () => {
    const o = parseOrder(RAW);
    expect(o.receiver).toEqual({
      name: "Ali Khan",
      phone: "+923001234567",
      address: "House 5, Street 6, G-10/2",
      city: "Islamabad",
    });
    expect(o.grams).toBe(750);
    expect(o.cod).toBe(true);
    expect(o.codMinor).toBe(250000);
    expect(o.fulfillmentOrderIds).toEqual(["gid://shopify/FulfillmentOrder/1"]);
    expect(bookingKey(o.id)).toBe("shopify-5551234");
  });
  it("prepaid orders collect nothing; missing weight uses the default", () => {
    const o = parseOrder({ ...RAW, paymentGatewayNames: ["shopify_payments"], totalWeight: 0 });
    expect(o.codMinor).toBe(0);
    expect(o.grams).toBe(500);
  });
  it("COD detection and phones", () => {
    expect(isCod(["Cash on Delivery (COD)"])).toBe(true);
    expect(isCod(["COD"])).toBe(true);
    expect(isCod(["bogus"])).toBe(false);
    expect(pkPhone("+92 300 1234567")).toBe("+923001234567");
    expect(pkPhone("3001234567")).toBe("+923001234567");
  });
});
