"use server";

import { pkMobile } from "@raftaar/schemas";
import { revalidatePath } from "next/cache";
import { type CareerError, careerErrorFrom } from "../../lib/public/careers";
import { sniffDoc } from "../../lib/public/rider-apply";
import { supabaseServer } from "../../lib/supabase/server";
import { pickedFile } from "../../components/ui/PhotoPick";
import { UUID } from "../../lib/shared/format";

const MAX_BYTES = 5 * 1024 * 1024;

export interface CareerState {
  readonly error: CareerError | null;
  readonly ref?: string;
}

/** Careers-form application: CV into the private bucket, then the database checks everything. */
export async function applyForJob(_prev: CareerState, form: FormData): Promise<CareerState> {
  const s = (k: string) => String(form.get(k) ?? "").trim();
  const opening = s("opening");
  const phone = pkMobile.safeParse(s("phone"));
  const years = Number(s("experience"));
  const cv = pickedFile(form, "cv");
  if (!UUID.test(opening)) return { error: "failed" };
  if (s("name").length < 2) return { error: "name" };
  if (!phone.success) return { error: "phone" };
  if (!UUID.test(s("city"))) return { error: "city" };
  if (s("education").length < 2 || !Number.isInteger(years) || years < 0 || years > 50)
    return { error: "details" };
  if (!cv || cv.size > MAX_BYTES) return { error: "cv" };
  const bytes = new Uint8Array(await cv.arrayBuffer());
  const type = sniffDoc(bytes);
  if (!type) return { error: "cv" };
  const supabase = await supabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "signin" };
  const ext = type === "application/pdf" ? "pdf" : type === "image/png" ? "png" : "jpg";
  const path = `${user.id}/${crypto.randomUUID()}.${ext}`;
  const up = await supabase.storage
    .from("job-cvs")
    .upload(path, bytes, { contentType: type, upsert: false });
  if (up.error) return { error: "cv" };
  const { data, error } = await supabase.rpc("apply_for_job", {
    p_opening: opening,
    p_name: s("name"),
    p_phone: phone.data,
    p_city: s("city"),
    p_education: s("education"),
    p_experience: years,
    p_cv_path: path,
    p_note: s("note") || null,
  });
  if (error) return { error: careerErrorFrom(error.message) };
  revalidatePath("/careers");
  return { error: null, ref: String((data as { ref?: string } | null)?.ref ?? "") };
}
