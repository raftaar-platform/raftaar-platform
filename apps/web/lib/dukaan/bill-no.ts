/** Offline bill numbers (T-571, ADR 0045): a device code + counter kept on this phone, per shop. */
import { deviceCode, formatBillNo } from "@raftaar/domain";

/** The next bill number for this shop on this phone. Browser only. */
export function nextBillNo(shopId: string): string {
  const devKey = `rx-dukaan-device:${shopId}`;
  const cntKey = `rx-dukaan-billno:${shopId}`;
  let dev = localStorage.getItem(devKey);
  if (!dev || !/^[A-HJ-NP-Z2-9]{4}$/.test(dev)) {
    const r = new Uint32Array(4);
    crypto.getRandomValues(r);
    dev = deviceCode([...r].map((x) => x / 2 ** 32));
    localStorage.setItem(devKey, dev);
    localStorage.setItem(cntKey, "0");
  }
  const n = (Number(localStorage.getItem(cntKey)) || 0) + 1;
  localStorage.setItem(cntKey, String(n));
  return formatBillNo(dev, n);
}
