/** "Load the bus" guided flow (T-547): one route at a time, crates → seal → manifest → conductor.
 * Pure helpers and EN/UR text; every step calls the existing crate and manifest actions, and the
 * database checks everything again. */

export type LoadStep = "crates" | "seal" | "manifest" | "conductor";
export const LOAD_STEPS: readonly LoadStep[] = ["crates", "seal", "manifest", "conductor"];

export interface LoadCrate {
  readonly id: string;
  readonly code: string;
  readonly parcels: number;
  readonly seal: string | null;
  /** OPEN, or SEALED waiting for a manifest. */
  readonly status: "OPEN" | "SEALED";
}
export interface LoadManifest {
  readonly id: string;
  readonly code: string;
  readonly vehicle: string;
  readonly crates: number;
  readonly status: "DRAFT" | "LOCKED";
  /** Conductor name once the handover is confirmed. */
  readonly conductor: string | null;
}
export interface LoadRoute {
  readonly corridor: string;
  readonly destination: string;
  readonly label: string;
  readonly crates: readonly LoadCrate[];
  readonly manifests: readonly LoadManifest[];
}

/** Where the route stands now. The staff can still open any step; this picks the default. */
export function currentStep(r: LoadRoute): LoadStep {
  const open = r.crates.filter((c) => c.status === "OPEN");
  const sealed = r.crates.filter((c) => c.status === "SEALED");
  const draft = r.manifests.find((m) => m.status === "DRAFT");
  const waiting = r.manifests.find((m) => m.status === "LOCKED" && !m.conductor);
  if (draft && (draft.crates > 0 || sealed.length > 0)) return "manifest";
  if (open.some((c) => c.parcels > 0) && sealed.length === 0) return "seal";
  if (open.length === 0 && sealed.length === 0 && waiting) return "conductor";
  if (sealed.length > 0) return "manifest";
  if (open.length === 0 && waiting) return "conductor";
  return "crates";
}

/** Done marks for the step indicator, for the bus being loaded now. Once a bus has left and
 * nothing new is in progress, the earlier steps count as done for that bus. */
export function stepDone(r: LoadRoute, s: LoadStep): boolean {
  const filled = r.crates.filter((c) => c.parcels > 0);
  const openFilled = r.crates.filter((c) => c.status === "OPEN" && c.parcels > 0);
  const sealed = r.crates.filter((c) => c.status === "SEALED");
  const draft = r.manifests.some((m) => m.status === "DRAFT");
  const locked = r.manifests.filter((m) => m.status === "LOCKED");
  const busGone = locked.length > 0 && filled.length === 0 && !draft;
  switch (s) {
    case "crates":
      return filled.length > 0 || busGone;
    case "seal":
      return (sealed.length > 0 && openFilled.length === 0) || busGone;
    case "manifest":
      return busGone;
    case "conductor":
      return busGone && locked.every((m) => m.conductor !== null);
  }
}

export const LOAD_TEXT = {
  en: {
    title: "Load the bus",
    back: "Back to hub",
    intro: "Follow the four steps for one route. Everything is saved as you go.",
    route: "Route",
    noRoute: "No bus routes start at this hub yet. An admin adds them.",
    steps: {
      crates: "Fill crates",
      seal: "Seal",
      manifest: "Manifest",
      conductor: "Conductor",
    } as Record<LoadStep, string>,
    stepOf: (n: number) => `Step ${n} of 4`,
    openCrate: "Open a new crate",
    noOpen: "No open crate for this route. Open one to start.",
    scan: (code: string) => `Scan parcels into ${code}`,
    add: "Add",
    parcels: (n: number) => `${n} parcels`,
    sealNo: "Seal number",
    sealBtn: "Seal crate",
    noToSeal: "Nothing to seal: add parcels to a crate first.",
    sealedWaiting: (n: number) => `${n} sealed crates waiting for the bus`,
    vehicle: "Bus / vehicle number",
    driver: "Driver name",
    phone: "Driver phone",
    create: "Create manifest",
    addAll: (n: number) => `Put ${n} sealed crates on the bus`,
    onBus: (n: number) => `${n} crates on this manifest`,
    lock: "Bus has left: lock manifest",
    lockWarn: "After locking, nothing can be added or removed, and every parcel goes in transit.",
    noLocked: "No bus has left on this route yet. Lock a manifest first.",
    link: "Make conductor link",
    linkHint: "Send the link on WhatsApp. Tell the code in person only, never with the link.",
    code: "Code to tell the conductor",
    share: "Share link on WhatsApp",
    confirmed: (who: string) => `Handed over: confirmed by ${who}`,
    waiting: "Waiting for the conductor to confirm",
    next: "Next step",
    allDone: "This route is done. Start the next bus any time.",
    fullDesks: "Full crate and manifest desks",
    saved: "Saved",
  },
  ur: {
    title: "بس لوڈ کریں",
    back: "ہب پر واپس",
    intro: "ایک روٹ کے لیے چار قدم پورے کریں۔ ہر قدم ساتھ ساتھ محفوظ ہوتا ہے۔",
    route: "روٹ",
    noRoute: "اس ہب سے ابھی کوئی بس روٹ نہیں۔ ایڈمن روٹ شامل کرتا ہے۔",
    steps: {
      crates: "کریٹ بھریں",
      seal: "سیل",
      manifest: "مینی فیسٹ",
      conductor: "کنڈکٹر",
    } as Record<LoadStep, string>,
    stepOf: (n: number) => `قدم ${n} از 4`,
    openCrate: "نیا کریٹ کھولیں",
    noOpen: "اس روٹ کا کوئی کھلا کریٹ نہیں۔ شروع کرنے کے لیے ایک کھولیں۔",
    scan: (code: string) => `${code} میں پارسل اسکین کریں`,
    add: "شامل کریں",
    parcels: (n: number) => `${n} پارسل`,
    sealNo: "سیل نمبر",
    sealBtn: "کریٹ سیل کریں",
    noToSeal: "سیل کے لیے کچھ نہیں: پہلے کریٹ میں پارسل ڈالیں۔",
    sealedWaiting: (n: number) => `${n} سیل شدہ کریٹ بس کے انتظار میں`,
    vehicle: "بس / گاڑی نمبر",
    driver: "ڈرائیور کا نام",
    phone: "ڈرائیور کا فون",
    create: "مینی فیسٹ بنائیں",
    addAll: (n: number) => `${n} سیل شدہ کریٹ بس پر چڑھائیں`,
    onBus: (n: number) => `اس مینی فیسٹ پر ${n} کریٹ`,
    lock: "بس روانہ: مینی فیسٹ لاک کریں",
    lockWarn: "لاک کے بعد کچھ شامل یا نکالا نہیں جا سکتا، اور ہر پارسل راستے میں شمار ہوگا۔",
    noLocked: "اس روٹ پر ابھی کوئی بس روانہ نہیں ہوئی۔ پہلے مینی فیسٹ لاک کریں۔",
    link: "کنڈکٹر لنک بنائیں",
    linkHint: "لنک واٹس ایپ پر بھیجیں۔ کوڈ صرف زبانی بتائیں، لنک کے ساتھ کبھی نہیں۔",
    code: "کنڈکٹر کو بتانے والا کوڈ",
    share: "واٹس ایپ پر لنک بھیجیں",
    confirmed: (who: string) => `حوالگی مکمل: ${who} نے تصدیق کی`,
    waiting: "کنڈکٹر کی تصدیق کا انتظار",
    next: "اگلا قدم",
    allDone: "یہ روٹ مکمل ہو گیا۔ اگلی بس کسی بھی وقت شروع کریں۔",
    fullDesks: "کریٹ اور مینی فیسٹ کے مکمل صفحات",
    saved: "محفوظ ہو گیا",
  },
} as const;
