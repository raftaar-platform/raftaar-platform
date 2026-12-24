"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { supabaseServer } from "../../../lib/supabase/server";
import { UUID } from "../../../lib/shared/format";

const CODES = [
  "ADMIN_ONLY",
  "CITY_NAME",
  "CITY_HAS_ACTIVE_NODES",
  "CITY_NOT_ACTIVE",
  "NODE_CODE_TAKEN",
  "NODE_CODE",
  "NODE_NAME",
  "PARENT_REQUIRED",
  "PARENT_TYPE",
  "PARENT_CITY",
  "NODE_PHONE",
  "NODE_LOCATION",
  "TYPE_IN_USE",
  "NODE_HAS_PARCELS",
  "NODE_HOLDS_CASH",
  "NODE_HAS_ACTIVE_OUTLETS",
  "OPERATOR_NAME_TAKEN",
  "OPERATOR_NAME",
  "OPERATOR_PHONE",
  "CORRIDOR_SAME_NODE",
  "CORRIDOR_ENDPOINT",
  "CORRIDOR_HOURS",
  "CORRIDOR_EXISTS",
  "NOT_FOUND",
];
const NODE_TYPES = ["outlet", "franchise_outlet", "city_hub", "gateway", "warehouse"];

const done = (r: string, anchor = ""): never => {
  revalidatePath("/admin/network");
  redirect(`/admin/network?r=${encodeURIComponent(r)}${anchor}`);
};
const id = (v: FormDataEntryValue | null) => {
  const s = String(v ?? "");
  return UUID.test(s) ? s : null;
};
const text = (v: FormDataEntryValue | null) => String(v ?? "").trim();
const num = (v: FormDataEntryValue | null) => {
  const s = text(v);
  if (s === "") return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : NaN;
};

async function call(fn: string, args: Record<string, unknown>, anchor: string): Promise<never> {
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc(fn, args);
  if (!error) return done("ok", anchor);
  return done(CODES.find((c) => error.message.includes(c)) ?? "failed", anchor);
}

export async function saveCity(form: FormData): Promise<void> {
  await call(
    "save_city",
    {
      p_id: id(form.get("id")),
      p_name: text(form.get("name")),
      p_district: text(form.get("district")) || null,
      p_province: text(form.get("province")) || null,
      p_is_pilot: form.get("pilot") === "on",
      p_active: form.get("active") === "on",
    },
    "#cities",
  );
}

export async function saveNode(form: FormData): Promise<void> {
  const type = text(form.get("type"));
  const city = id(form.get("city"));
  const lat = num(form.get("lat"));
  const lng = num(form.get("lng"));
  if (!NODE_TYPES.includes(type) || !city) done("failed", "#nodes");
  if (Number.isNaN(lat) || Number.isNaN(lng)) done("NODE_LOCATION", "#nodes");
  await call(
    "save_node",
    {
      p_id: id(form.get("id")),
      p_code: text(form.get("code")).toUpperCase(),
      p_type: type,
      p_name: text(form.get("name")),
      p_city: city,
      p_parent: id(form.get("parent")),
      p_address: text(form.get("address")) || null,
      p_lat: lat,
      p_lng: lng,
      p_phone: text(form.get("phone")) || null,
      p_active: form.get("active") === "on",
    },
    "#nodes",
  );
}

export async function saveOperator(form: FormData): Promise<void> {
  await call(
    "save_transport_operator",
    {
      p_id: id(form.get("id")),
      p_name: text(form.get("name")),
      p_phone: text(form.get("phone")) || null,
      p_active: form.get("active") === "on",
      p_kind: ["bus_company", "truck_owner", "van_owner", "other"].includes(text(form.get("kind")))
        ? text(form.get("kind"))
        : "bus_company",
    },
    "#operators",
  );
}

export async function saveCorridor(form: FormData): Promise<void> {
  const origin = id(form.get("origin"));
  const destination = id(form.get("destination"));
  const hours = num(form.get("hours"));
  if (!origin || !destination || hours === null || Number.isNaN(hours))
    done("CORRIDOR_HOURS", "#corridors");
  await call(
    "save_corridor",
    {
      p_id: id(form.get("id")),
      p_origin: origin,
      p_destination: destination,
      p_operator: id(form.get("operator")),
      p_hours: hours,
      p_active: form.get("active") === "on",
    },
    "#corridors",
  );
}
