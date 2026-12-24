import {
  STREAK_MIN_PER_WEEK,
  challengeState,
  earnedBadges,
  weeklyStreak,
  type BadgeCode,
  type ChallengeState,
} from "@raftaar/domain";

export interface ActivityData {
  readonly today: string;
  readonly deliveredTotal: number;
  readonly delivered7d: number;
  readonly rto7d: number;
  readonly ratingAverage: number | null;
  readonly weeks: Readonly<Record<string, number>>;
  readonly challenges: readonly {
    readonly id: string;
    readonly title_en: string;
    readonly title_ur: string;
    readonly target: number;
    readonly bonus: number;
    readonly starts_on: string;
    readonly ends_on: string;
    readonly progress: number;
    readonly awarded: boolean;
  }[];
}

export const parseActivity = (v: unknown): ActivityData => {
  const o = (v ?? {}) as Record<string, unknown>;
  const weeks: Record<string, number> = {};
  if (o.weeks && typeof o.weeks === "object") {
    for (const [k, n] of Object.entries(o.weeks as Record<string, unknown>)) weeks[k] = Number(n);
  }
  return {
    today: typeof o.today === "string" ? o.today : new Date().toISOString().slice(0, 10),
    deliveredTotal: Number(o.delivered_total ?? 0),
    delivered7d: Number(o.delivered_7d ?? 0),
    rto7d: Number(o.rto_7d ?? 0),
    ratingAverage: typeof o.rating_average === "number" ? o.rating_average : null,
    weeks,
    challenges: Array.isArray(o.challenges) ? (o.challenges as ActivityData["challenges"]) : [],
  };
};

const BADGE_ICON: Record<BadgeCode, string> = {
  FIRST_10: "🥉",
  CENTURY: "🥈",
  THOUSAND: "🥇",
  CLEAN_WEEK: "✨",
  TOP_RATED: "⭐",
  STREAK_4: "🔥",
  STREAK_12: "🏆",
};

const T = {
  en: {
    badges: "Badges",
    noBadges: "No badges yet. Your first one comes at 10 delivered parcels.",
    badge: {
      FIRST_10: "10 delivered",
      CENTURY: "100 delivered",
      THOUSAND: "1,000 delivered",
      CLEAN_WEEK: "Clean week: no returns",
      TOP_RATED: "Top rated: 4.8 or more",
      STREAK_4: "4-week streak",
      STREAK_12: "12-week streak",
    } as Record<BadgeCode, string>,
    streak: "Weekly streak",
    weeks: (n: number) => (n === 1 ? "1 week" : `${n} weeks`),
    streakHow: (seller: boolean) =>
      seller
        ? "A week counts when at least one of your parcels is delivered (Monday to Sunday)."
        : `A week counts when you deliver at least ${STREAK_MIN_PER_WEEK.rider} parcels (Monday to Sunday).`,
    challenges: "Challenges",
    noChallenges: "No challenge right now. New ones appear here.",
    of: (p: number, t: number) => `${p} of ${t} delivered`,
    bonus: (b: number) => `+${b} points`,
    to: "to",
    until: "",
    state: {
      UPCOMING: "Starts soon",
      OPEN: "Open",
      DONE: "Done",
      MISSED: "Ended",
    } as Record<ChallengeState, string>,
    added: "Bonus added",
    adding: "Bonus is added within the hour",
  },
  ur: {
    badges: "بیج",
    noBadges: "ابھی کوئی بیج نہیں۔ پہلا بیج 10 پارسل ڈیلیور ہونے پر ملے گا۔",
    badge: {
      FIRST_10: "10 ڈیلیوریاں",
      CENTURY: "100 ڈیلیوریاں",
      THOUSAND: "1,000 ڈیلیوریاں",
      CLEAN_WEEK: "صاف ہفتہ: کوئی واپسی نہیں",
      TOP_RATED: "بہترین ریٹنگ: 4.8 یا زیادہ",
      STREAK_4: "4 ہفتوں کا سلسلہ",
      STREAK_12: "12 ہفتوں کا سلسلہ",
    } as Record<BadgeCode, string>,
    streak: "ہفتہ وار سلسلہ",
    weeks: (n: number) => `${n} ہفتے`,
    streakHow: (seller: boolean) =>
      seller
        ? "ہفتہ تب گنا جاتا ہے جب آپ کا کم از کم ایک پارسل ڈیلیور ہو (پیر سے اتوار)۔"
        : `ہفتہ تب گنا جاتا ہے جب آپ کم از کم ${STREAK_MIN_PER_WEEK.rider} پارسل ڈیلیور کریں (پیر سے اتوار)۔`,
    challenges: "چیلنج",
    noChallenges: "ابھی کوئی چیلنج نہیں۔ نئے چیلنج یہاں نظر آئیں گے۔",
    of: (p: number, t: number) => `${t} میں سے ${p} ڈیلیور`,
    bonus: (b: number) => `+${b} پوائنٹس`,
    to: "سے",
    until: "تک",
    state: {
      UPCOMING: "جلد شروع",
      OPEN: "جاری",
      DONE: "مکمل",
      MISSED: "ختم",
    } as Record<ChallengeState, string>,
    added: "انعام مل گیا",
    adding: "انعام ایک گھنٹے میں مل جائے گا",
  },
} as const;

/** Badges, weekly streak and challenges for a seller or a rider (T-075 slice 2). */
export function ActivityCard({
  data,
  lang,
  seller,
}: {
  readonly data: ActivityData;
  readonly lang: "en" | "ur";
  readonly seller: boolean;
}) {
  const t = T[lang];
  const role = seller ? "seller" : "rider";
  const streak = weeklyStreak(data.weeks, data.today, STREAK_MIN_PER_WEEK[role]);
  const badges = earnedBadges(
    {
      deliveredTotal: data.deliveredTotal,
      delivered7d: data.delivered7d,
      rto7d: data.rto7d,
      ratingAverage: data.ratingAverage,
      streakWeeks: streak,
    },
    role,
  );
  return (
    <section dir={lang === "ur" ? "rtl" : "ltr"} lang={lang} style={{ marginTop: 24 }}>
      <div
        className="rx-grid"
        style={{ gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: 12 }}
      >
        <div className="rx-stat">
          <div className="rx-stat__label">{t.streak}</div>
          <div className="rx-stat__value">{t.weeks(streak)}</div>
          <div className="rx-stat__note">{t.streakHow(seller)}</div>
        </div>
      </div>

      <h2 className="rx-h3">{t.badges}</h2>
      {badges.length === 0 ? (
        <p className="rx-muted">{t.noBadges}</p>
      ) : (
        <ul className="rx-badges">
          {badges.map((b) => (
            <li key={b} className="rx-badge-chip">
              <span aria-hidden="true">{BADGE_ICON[b]}</span> {t.badge[b]}
            </li>
          ))}
        </ul>
      )}

      <h2 className="rx-h3">{t.challenges}</h2>
      {data.challenges.length === 0 ? (
        <p className="rx-muted">{t.noChallenges}</p>
      ) : (
        <ul className="rx-challenges">
          {data.challenges.map((c) => {
            const st = challengeState(
              { target: c.target, startsOn: c.starts_on, endsOn: c.ends_on },
              c.progress,
              data.today,
            );
            const pct = Math.min(100, Math.round((c.progress / Math.max(1, c.target)) * 100));
            return (
              <li key={c.id} className="rx-card rx-challenge">
                <div className="rx-challenge__head">
                  <strong>{lang === "ur" ? c.title_ur : c.title_en}</strong>
                  <span className="rx-chip">{t.state[st]}</span>
                </div>
                <div className="rx-muted">
                  <bdi className="rx-ltr">{c.starts_on}</bdi> {t.to}{" "}
                  <bdi className="rx-ltr">{c.ends_on}</bdi>
                  {t.until ? ` ${t.until}` : ""} · {t.bonus(c.bonus)}
                </div>
                <div
                  className="rx-progress"
                  role="progressbar"
                  aria-valuemin={0}
                  aria-valuemax={c.target}
                  aria-valuenow={Math.min(c.progress, c.target)}
                  aria-label={t.of(c.progress, c.target)}
                >
                  <span style={{ width: `${pct}%` }} />
                </div>
                <div>
                  {t.of(Math.min(c.progress, c.target), c.target)}
                  {st === "DONE" ? ` · ${c.awarded ? t.added : t.adding}` : ""}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
