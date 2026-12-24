import Link from "next/link";
import type { LabelData } from "../../lib/booking/labels";
import { LABELS_TEXT } from "../../lib/booking/labels-text";
import { ShippingLabel } from "./ShippingLabel";
import { PrintButton } from "./PrintButton";

/** Screen toolbar + the labels. On paper only the labels print, one per page. */
export function LabelSheet({
  labels,
  lang,
  backHref,
}: {
  readonly labels: readonly LabelData[];
  readonly lang: "en" | "ur";
  readonly backHref: string;
}) {
  const t = LABELS_TEXT[lang];
  return (
    <main className="rx-labels">
      <div className="rx-labels__bar" lang={lang} dir={lang === "ur" ? "rtl" : "ltr"}>
        <div>
          <h1 className="rx-h3" style={{ margin: 0 }}>
            {labels.length ? t.title(labels.length) : t.none}
          </h1>
          {labels.length ? <p className="rx-field__hint">{t.lead}</p> : null}
        </div>
        <div className="rx-labels__actions">
          {labels.length ? <PrintButton>{t.print}</PrintButton> : null}
          <Link href={backHref} className="rx-btn rx-btn--secondary">
            {t.back}
          </Link>
        </div>
      </div>
      <div className="rx-labels__pages">
        {labels.map((l) => (
          <ShippingLabel key={l.awb} label={l} />
        ))}
      </div>
    </main>
  );
}
