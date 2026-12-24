import { REWARDS, pointsToNextLevel, type RewardLevel } from "@raftaar/domain";
import { EmptyRow } from "../ui/EmptyRow";
import { pkTime } from "../../lib/shared/format";

export interface RewardsData {
  readonly balance: number;
  readonly lifetime: number;
  readonly level: RewardLevel;
  readonly recent: readonly {
    readonly at: string;
    readonly points: number;
    readonly reason: string;
    readonly awb: string | null;
    readonly job: string | null;
    readonly expires_at: string;
  }[];
}

export const parseRewards = (v: unknown): RewardsData => {
  const o = (v ?? {}) as Partial<RewardsData>;
  const level = (["BRONZE", "SILVER", "GOLD", "PLATINUM"] as const).find((l) => l === o.level);
  return {
    balance: Number(o.balance ?? 0),
    lifetime: Number(o.lifetime ?? 0),
    level: level ?? "BRONZE",
    recent: Array.isArray(o.recent) ? o.recent : [],
  };
};

const T = {
  en: {
    balance: "Points",
    level: "Level",
    lifetime: "lifetime",
    next: (n: number, l: string) => `${n} more points to ${l}`,
    top: "Top level reached",
    how: (seller: boolean) =>
      seller
        ? `You earn ${REWARDS.sellerPointsPerDelivery} points for every delivered parcel. Points last ${REWARDS.expiryMonths} months.`
        : `You earn ${REWARDS.riderPointsPerDelivery} points for every delivery, shop deliveries too. Points last ${REWARDS.expiryMonths} months.`,
    note: "Points are for activity only. They are not money and cannot be bought.",
    history: "Recent points",
    when: "When",
    what: "For",
    pts: "Points",
    empty: "No points yet. They appear here after your first delivery.",
    reason: {
      DELIVERED: "Delivered",
      LOCAL_DELIVERED: "Shop delivery",
      TAKEN_BACK: "Taken back",
      CHALLENGE: "Challenge bonus",
    } as Record<string, string>,
    levels: { BRONZE: "Bronze", SILVER: "Silver", GOLD: "Gold", PLATINUM: "Platinum" },
  },
  ur: {
    balance: "پوائنٹس",
    level: "لیول",
    lifetime: "کل",
    next: (n: number, l: string) => `${l} کے لیے ${n} پوائنٹس اور`,
    top: "سب سے اونچا لیول",
    how: (seller: boolean) =>
      seller
        ? `ہر ڈیلیور ہونے والے پارسل پر ${REWARDS.sellerPointsPerDelivery} پوائنٹس۔ پوائنٹس ${REWARDS.expiryMonths} مہینے چلتے ہیں۔`
        : `ہر ڈیلیوری پر ${REWARDS.riderPointsPerDelivery} پوائنٹس، دکانوں کی ڈیلیوری پر بھی۔ پوائنٹس ${REWARDS.expiryMonths} مہینے چلتے ہیں۔`,
    note: "پوائنٹس صرف کام پر ملتے ہیں۔ یہ پیسے نہیں اور خریدے نہیں جا سکتے۔",
    history: "حالیہ پوائنٹس",
    when: "کب",
    what: "کس لیے",
    pts: "پوائنٹس",
    empty: "ابھی کوئی پوائنٹ نہیں۔ پہلی ڈیلیوری کے بعد یہاں نظر آئیں گے۔",
    reason: {
      DELIVERED: "ڈیلیور ہوا",
      LOCAL_DELIVERED: "دکان کی ڈیلیوری",
      TAKEN_BACK: "واپس لیے گئے",
      CHALLENGE: "چیلنج کا انعام",
    } as Record<string, string>,
    levels: { BRONZE: "برونز", SILVER: "سلور", GOLD: "گولڈ", PLATINUM: "پلاٹینم" },
  },
} as const;

/** Points, level and recent entries for a seller or a rider (T-075). */
export function RewardsCard({
  data,
  lang,
  seller,
}: {
  readonly data: RewardsData;
  readonly lang: "en" | "ur";
  readonly seller: boolean;
}) {
  const t = T[lang];
  const next = pointsToNextLevel(data.lifetime);
  return (
    <section dir={lang === "ur" ? "rtl" : "ltr"} lang={lang}>
      <div
        className="rx-grid"
        style={{ gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: 12 }}
      >
        <div className="rx-stat rx-stat--brand">
          <div className="rx-stat__label">{t.balance}</div>
          <div className="rx-stat__value rx-ltr">{data.balance.toLocaleString("en-PK")}</div>
          <div className="rx-stat__note">
            {t.lifetime}: <span className="rx-ltr">{data.lifetime.toLocaleString("en-PK")}</span>
          </div>
        </div>
        <div className="rx-stat">
          <div className="rx-stat__label">{t.level}</div>
          <div className="rx-stat__value">{t.levels[data.level]}</div>
          <div className="rx-stat__note">
            {next ? t.next(next.needed, t.levels[next.next]) : t.top}
          </div>
        </div>
      </div>
      <p className="rx-muted" style={{ marginTop: 16 }}>
        {t.how(seller)} {t.note}
      </p>
      <h2 className="rx-h3">{t.history}</h2>
      <div className="rx-table-wrap">
        <table className="rx-table">
          <thead>
            <tr>
              <th>{t.when}</th>
              <th>{t.what}</th>
              <th>{t.pts}</th>
            </tr>
          </thead>
          <tbody>
            {data.recent.length === 0 ? <EmptyRow cols={3} text={t.empty} /> : null}
            {data.recent.map((r, i) => (
              <tr key={`${r.at}-${i}`}>
                <td data-label={t.when}>
                  <span className="rx-ltr">{pkTime(r.at)}</span>
                </td>
                <td data-label={t.what}>
                  {t.reason[r.reason] ?? r.reason}{" "}
                  {r.awb || r.job ? <span className="rx-ltr">{r.awb ?? r.job}</span> : null}
                </td>
                <td data-label={t.pts}>
                  <span className="rx-ltr">{r.points > 0 ? `+${r.points}` : r.points}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
