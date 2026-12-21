import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { SUPABASE_URL, supabaseKey } from "./config";

/** Supabase client for server components and server actions; the session lives in secure cookies. */
export async function supabaseServer() {
  const store = await cookies();
  return createServerClient(SUPABASE_URL, supabaseKey(), {
    // No browser code reads the session, so its cookies are HttpOnly (ASVS 3.4.2, T-152).
    cookieOptions: { httpOnly: true, secure: true, sameSite: "lax", path: "/" },
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list) => {
        try {
          for (const { name, value, options } of list) store.set(name, value, options);
        } catch {
          // Server components cannot set cookies; the next server action refreshes them.
        }
      },
    },
  });
}
