import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { SiteFooter, SiteHeader } from "../../../components/SiteChrome";
import { Banner } from "../../../components/ui/Feedback";
import { Field } from "../../../components/ui/Field";
import { isLang } from "../../../lib/staff/login-text";
import { isStaff2faError, STAFF_2FA_TEXT } from "../../../lib/staff/staff-2fa-text";
import { safeStaffNext, staffMfaStatus } from "../../../lib/staff/staff-auth";
import { supabaseServer } from "../../../lib/supabase/server";
import { verifyStaffCode } from "./actions";

export const metadata: Metadata = { title: "Two-step sign-in", robots: { index: false } };

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? (v[0] ?? "") : (v ?? ""));

interface Setup {
  readonly factorId: string;
  readonly qr: string | null;
  readonly secret: string | null;
}

type Client = Awaited<ReturnType<typeof supabaseServer>>;

/**
 * Uses the person's verified authenticator if they have one; otherwise starts a fresh
 * enrolment (stale unfinished ones are removed first, so only one is ever pending).
 */
async function prepare(supabase: Client): Promise<Setup | null> {
  const { data, error } = await supabase.auth.mfa.listFactors();
  if (error) return null;
  const verified = data.totp[0];
  if (verified) return { factorId: verified.id, qr: null, secret: null };
  for (const f of data.all) {
    if (f.factor_type === "totp" && f.status === "unverified") {
      await supabase.auth.mfa.unenroll({ factorId: f.id });
    }
  }
  const enrolled = await supabase.auth.mfa.enroll({
    factorType: "totp",
    issuer: "Raftaar Express",
    friendlyName: `Raftaar staff ${new Date().toISOString().slice(0, 16)}`,
  });
  if (enrolled.error) return null;
  return {
    factorId: enrolled.data.id,
    qr: enrolled.data.totp.qr_code,
    secret: enrolled.data.totp.secret,
  };
}

export default async function Staff2faPage({
  searchParams,
}: {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const lang = isLang(one(sp.lang)) ? (one(sp.lang) as "en" | "ur") : "ur";
  const t = STAFF_2FA_TEXT[lang];
  const next = safeStaffNext(one(sp.next));
  const err = one(sp.error);

  const supabase = await supabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const status = await staffMfaStatus(supabase);
  if (status === "none") redirect("/seller");
  if (status === "verified") redirect(next);

  const setup = await prepare(supabase);
  const other = lang === "ur" ? "en" : "ur";

  return (
    <>
      <SiteHeader />
      <main className="rx-container rx-auth" lang={lang} dir={lang === "ur" ? "rtl" : "ltr"}>
        <Link
          className="rx-langswitch"
          lang={other}
          href={`/staff/2fa?${new URLSearchParams({ lang: other, next }).toString()}`}
        >
          {t.switchTo}
        </Link>
        <section className="rx-card" aria-labelledby="mfa-title">
          <h1 id="mfa-title" className="rx-auth__title">
            {t.title}
          </h1>
          {!setup ? (
            <Banner tone="danger">{t.errors.failed}</Banner>
          ) : (
            <>
              <p className="rx-auth__lead">{setup.qr ? t.leadSetup : t.leadVerify}</p>
              {setup.qr ? (
                <div className="rx-mfa__setup">
                  <img
                    src={setup.qr}
                    alt="QR code for your authenticator app"
                    width={200}
                    height={200}
                  />
                  <p className="rx-mfa__manual">
                    {t.manual} <code className="rx-ltr">{setup.secret}</code>
                  </p>
                </div>
              ) : null}
              {isStaff2faError(err) ? (
                <div style={{ marginTop: 16 }}>
                  <Banner tone="danger">{t.errors[err]}</Banner>
                </div>
              ) : null}
              <form action={verifyStaffCode} style={{ display: "grid", gap: 16, marginTop: 16 }}>
                <input type="hidden" name="lang" value={lang} />
                <input type="hidden" name="next" value={next} />
                <input type="hidden" name="factor" value={setup.factorId} />
                <Field id="code" label={t.code}>
                  <input
                    id="code"
                    name="code"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    pattern="[0-9]{6}"
                    maxLength={6}
                    required
                    className="rx-input rx-ltr"
                    style={{ letterSpacing: "0.4em", fontSize: 22, textAlign: "center" }}
                    aria-invalid={err === "code" || err === "wrong" ? true : undefined}
                  />
                </Field>
                <button type="submit" className="rx-btn rx-btn--primary rx-btn--lg rx-btn--block">
                  {t.verify}
                </button>
              </form>
            </>
          )}
          <p className="rx-auth__trust">{t.lost}</p>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
