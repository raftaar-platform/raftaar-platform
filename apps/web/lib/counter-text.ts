interface Text {
  readonly title: string;
  readonly outlet: string;
  readonly noOutlet: string;
  readonly scanTitle: string;
  readonly scanHint: string;
  readonly scanPh: string;
  readonly scanBad: string;
  readonly scanned: string;
  readonly scaleTitle: string;
  readonly scaleHint: string;
  readonly connect: string;
  readonly disconnect: string;
  readonly noSerial: string;
  readonly baud: string;
  readonly waiting: string;
  readonly moving: string;
  readonly stable: string;
  readonly manual: string;
  readonly manualPh: string;
  readonly manualBad: string;
  readonly scaleError: string;
  readonly printTitle: string;
  readonly printHint: readonly string[];
  readonly printTest: string;
  readonly checks: string;
  readonly ready: string;
  readonly notYet: string;
}

export const COUNTER_TEXT: Record<"en" | "ur", Text> = {
  en: {
    title: "Counter",
    outlet: "Outlet",
    noOutlet: "Your account is not linked to an outlet yet. Ask a super admin.",
    scanTitle: "Scanner",
    scanHint:
      "Click the box, then scan a label. A USB or Bluetooth scanner types the number and presses Enter.",
    scanPh: "Scan or type a tracking number",
    scanBad: "Not a Raftaar tracking number. Scan again.",
    scanned: "Scanned",
    scaleTitle: "Scale",
    scaleHint:
      "Connect a USB scale (Chrome or Edge on a computer). If your scale cannot connect, type the weight.",
    connect: "Connect scale",
    disconnect: "Disconnect",
    noSerial:
      "This browser cannot talk to a scale. Use Chrome or Edge on a computer, or type the weight.",
    baud: "Speed",
    waiting: "Waiting for weight…",
    moving: "Weight still moving…",
    stable: "Stable",
    manual: "Or type weight (kg)",
    manualPh: "e.g. 1.25",
    manualBad: "Weight should be between 0.001 and 100 kg.",
    scaleError: "The scale stopped answering. Check the cable and connect again.",
    printTitle: "Label printer",
    printHint: [
      "Load 4×6 inch (100×150 mm) labels.",
      "In the print window choose the label printer, paper 4×6, margins none, scale 100%.",
      "The test label says TEST LABEL - DO NOT SHIP.",
    ],
    printTest: "Print test label",
    checks: "Ready checks",
    ready: "Ready",
    notYet: "Not yet",
  },
  ur: {
    title: "کاؤنٹر",
    outlet: "آؤٹ لیٹ",
    noOutlet: "آپ کا اکاؤنٹ ابھی کسی آؤٹ لیٹ سے منسلک نہیں۔ سپر ایڈمن سے رابطہ کریں۔",
    scanTitle: "اسکینر",
    scanHint:
      "خانے پر کلک کریں، پھر لیبل اسکین کریں۔ USB یا بلوٹوتھ اسکینر نمبر لکھ کر خود Enter دباتا ہے۔",
    scanPh: "ٹریکنگ نمبر اسکین کریں یا لکھیں",
    scanBad: "یہ رفتار کا ٹریکنگ نمبر نہیں۔ دوبارہ اسکین کریں۔",
    scanned: "اسکین ہوئے",
    scaleTitle: "ترازو",
    scaleHint: "USB ترازو جوڑیں (کمپیوٹر پر Chrome یا Edge)۔ اگر ترازو نہ جڑے تو وزن لکھ دیں۔",
    connect: "ترازو جوڑیں",
    disconnect: "منقطع کریں",
    noSerial:
      "یہ براؤزر ترازو سے بات نہیں کر سکتا۔ کمپیوٹر پر Chrome یا Edge استعمال کریں یا وزن لکھ دیں۔",
    baud: "رفتار",
    waiting: "وزن کا انتظار…",
    moving: "وزن ابھی ہل رہا ہے…",
    stable: "مستحکم",
    manual: "یا وزن لکھیں (کلو)",
    manualPh: "مثلاً 1.25",
    manualBad: "وزن 0.001 سے 100 کلو کے درمیان ہو۔",
    scaleError: "ترازو نے جواب دینا بند کر دیا۔ تار چیک کر کے دوبارہ جوڑیں۔",
    printTitle: "لیبل پرنٹر",
    printHint: [
      "4×6 انچ (100×150 ملی میٹر) کے لیبل لگائیں۔",
      "پرنٹ ونڈو میں لیبل پرنٹر چنیں، کاغذ 4×6، مارجن none، اسکیل 100%۔",
      "ٹیسٹ لیبل پر TEST LABEL - DO NOT SHIP لکھا ہوتا ہے۔",
    ],
    printTest: "ٹیسٹ لیبل پرنٹ کریں",
    checks: "تیاری کی جانچ",
    ready: "تیار",
    notYet: "ابھی نہیں",
  },
};
