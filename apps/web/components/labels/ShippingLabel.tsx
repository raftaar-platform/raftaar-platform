import { code128Path, qrPath } from "../../lib/shared/barcode";
import { CONTACT } from "../../lib/public/contact";
import { kg, type LabelData, labelDate, localPhone, SERVICE_LABEL } from "../../lib/booking/labels";

import { SITE_URL } from "../../lib/public/site-map";
import { rs } from "../../lib/shared/format";

/**
 * One 100 × 150 mm shipping label (fits 4×6 in thermal rolls and A6 sheets).
 * Black on white only, large type for riders, both barcodes carry the AWB.
 */
export function ShippingLabel({ label: l }: { readonly label: LabelData }) {
  const bars = code128Path(l.awb);
  const qr = qrPath(`${SITE_URL}/track?awb=${l.awb}`);
  return (
    <article className="rx-label" aria-label={`Label ${l.awb}`}>
      <header className="rx-label__top">
        <strong className="rx-label__brand">RAFTAAR EXPRESS</strong>
        <span className="rx-label__service">
          {SERVICE_LABEL[l.service] ?? l.service.toUpperCase()}
        </span>
      </header>

      <div className="rx-label__route">
        <span>{l.originCity}</span>
        <span aria-hidden="true">→</span>
        <strong>{l.destinationCity}</strong>
      </div>

      <div className="rx-label__barcode">
        <svg
          viewBox={`0 0 ${bars.modules} 1`}
          preserveAspectRatio="none"
          role="img"
          aria-label={`Barcode ${l.awb}`}
        >
          <path d={bars.d} fill="#000" />
        </svg>
        <p className="rx-label__awb">{l.awb}</p>
      </div>

      <section className="rx-label__to">
        <p className="rx-label__tag">TO</p>
        <p className="rx-label__name">{l.receiverName}</p>
        <p className="rx-label__phone">{localPhone(l.receiverPhone)}</p>
        <p className="rx-label__addr">{l.receiverAddress}</p>
        <p className="rx-label__city">{l.destinationCity.toUpperCase()}</p>
      </section>

      <div className="rx-label__money">
        {l.codMinor > 0 ? (
          <>
            <span className="rx-label__tag">COLLECT CASH · نقد وصول کریں</span>
            <strong>{rs(l.codMinor)}</strong>
          </>
        ) : (
          <>
            <span className="rx-label__tag">NO CASH · کوئی رقم نہیں</span>
            <strong>NO COD</strong>
          </>
        )}
      </div>

      <section className="rx-label__bottom">
        <div className="rx-label__from">
          <p className="rx-label__tag">FROM</p>
          <p>{l.sellerName}</p>
          {l.sellerPhone ? <p>{localPhone(l.sellerPhone)}</p> : null}
          <p>
            {kg(l.weightGrams)} · {labelDate(l.bookedAt)}
          </p>
        </div>
        <svg
          className="rx-label__qr"
          viewBox={`0 0 ${qr.size} ${qr.size}`}
          role="img"
          aria-label="Track this parcel"
        >
          <path d={qr.d} fill="#000" />
        </svg>
      </section>

      <footer className="rx-label__foot">
        Help {CONTACT.phoneDisplay} · raftaarexpress.pk/track
      </footer>
    </article>
  );
}
