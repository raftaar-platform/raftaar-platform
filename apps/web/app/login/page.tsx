import { safeSellerNext } from "../../lib/staff/login-next";
import type { Metadata } from "next";
import Link from "next/link";
import { CONTACT, whatsapp } from "../../lib/public/contact";
import { SiteFooter, SiteHeader } from "../../components/SiteChrome";
import { Banner } from "../../components/ui/Feedback";
import { Field, Input } from "../../components/ui/Field";
import { isLang, isLoginError, LOGIN_TEXT } from "../../lib/staff/login-text";
import { sendCode, verifyCode } from "./actions";

export const metadata: Metadata = { title: "Sign in", robots: { index: false } };

interface LoginPageProps {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}

const one = (v: string | string[] | undefined): string =>
  Array.isArray(v) ? (v[0] ?? "") : (v ?? "");

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const sp = await searchParams;
  const lang = isLang(one(sp.lang)) ? (one(sp.lang) as "en" | "ur") : "ur";
  const t = LOGIN_TEXT[lang];
  const step = one(sp.step) === "code" ? "code" : "email";
  const email = one(sp.email).slice(0, 254);
  const err = one(sp.error);
  const mode = one(sp.mode) === "signup" ? "signup" : "signin";
  const name = one(sp.name).slice(0, 120);
  const next = safeSellerNext(one(sp.next));
  const other = lang === "ur" ? "en" : "ur";

  return (
    <>
      <SiteHeader />
      <main className="rx-container rx-auth" lang={lang} dir={lang === "ur" ? "rtl" : "ltr"}>
        <div className="rx-auth__bar">
          <Link
            className="rx-langswitch"
            lang={other}
            href={`/login?${new URLSearchParams({ lang: other, ...(step === "code" ? { step, email } : {}) }).toString()}`}
          >
            {t.switchTo}
          </Link>
        </div>
        {step === "email" ? (
          <section className="rx-card" aria-labelledby="login-title">
            <div className="rx-tabs" role="tablist" aria-label={t.title}>
              <Link
                role="tab"
                aria-selected={mode === "signin"}
                className={`rx-tab ${mode === "signin" ? "is-active" : ""}`}
                href={`/login?lang=${lang}`}
              >
                {t.tabSignin}
              </Link>
              <Link
                role="tab"
                aria-selected={mode === "signup"}
                className={`rx-tab ${mode === "signup" ? "is-active" : ""}`}
                href={`/login?lang=${lang}&mode=signup`}
              >
                {t.tabSignup}
              </Link>
            </div>
            <h1 id="login-title" className="rx-auth__title">
              {mode === "signup" ? t.signupTitle : t.title}
            </h1>
            <p className="rx-auth__lead">{mode === "signup" ? t.signupLead : t.lead}</p>
            {isLoginError(err) ? <Banner tone="danger">{t.errors[err]}</Banner> : null}
            {err === "noaccount" ? (
              <p style={{ marginTop: 12 }}>
                <Link
                  href={`/login?${new URLSearchParams({ lang, mode: "signup", email }).toString()}`}
                  className="rx-btn rx-btn--secondary"
                >
                  {t.signupTitle}
                </Link>
              </p>
            ) : null}
            <form action={sendCode} style={{ display: "grid", gap: 16, marginTop: 16 }}>
              <input type="hidden" name="lang" value={lang} />
              {next ? <input type="hidden" name="next" value={next} /> : null}
              <input type="hidden" name="mode" value={mode} />
              {mode === "signup" ? (
                <Field id="name" label={t.name}>
                  <Input
                    id="name"
                    autoComplete="name"
                    defaultValue={name}
                    minLength={2}
                    maxLength={120}
                    required
                    invalid={err === "name"}
                  />
                </Field>
              ) : null}
              <Field id="email" label={t.email}>
                <Input
                  id="email"
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  defaultValue={email}
                  invalid={err === "email"}
                />
              </Field>
              <button type="submit" className="rx-btn rx-btn--brand rx-btn--lg rx-btn--block">
                {mode === "signup" ? t.createSend : t.sendCode}
              </button>
            </form>
            <p className="rx-auth__trust">{t.trust}</p>
            <p className="rx-auth__help">
              {t.help}{" "}
              <a
                href={whatsapp("Assalam-o-Alaikum, I need help signing in to Raftaar Express.")}
                className="rx-ltr"
                target="_blank"
                rel="noopener noreferrer"
              >
                {CONTACT.phoneDisplay}
              </a>
            </p>
          </section>
        ) : (
          <section className="rx-card" aria-labelledby="code-title">
            <h1 id="code-title" className="rx-auth__title">
              {t.codeTitle}
            </h1>
            <p className="rx-auth__lead">
              {t.codeLead} <strong className="rx-ltr">{email}</strong>
            </p>
            {isLoginError(err) ? (
              <div style={{ marginTop: 16 }}>
                <Banner tone="danger">{t.errors[err]}</Banner>
              </div>
            ) : null}
            <form action={verifyCode} style={{ display: "grid", gap: 16, marginTop: 16 }}>
              <input type="hidden" name="lang" value={lang} />
              {next ? <input type="hidden" name="next" value={next} /> : null}
              <input type="hidden" name="email" value={email} />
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
            <div className="rx-pills" style={{ marginTop: 16 }}>
              <form action={sendCode}>
                <input type="hidden" name="lang" value={lang} />
                {next ? <input type="hidden" name="next" value={next} /> : null}
                <input type="hidden" name="email" value={email} />
                <button type="submit" className="rx-btn rx-btn--ghost">
                  {t.resend}
                </button>
              </form>
              <Link href={`/login?lang=${lang}`} className="rx-btn rx-btn--ghost">
                {t.other}
              </Link>
            </div>
          </section>
        )}
      </main>
      <SiteFooter />
    </>
  );
}
