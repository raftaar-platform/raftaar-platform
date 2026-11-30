/**
 * Privacy policy and terms of service text. Kept as data so the pages share one layout and
 * the wording can be reviewed in one place. A lawyer must review both before the public
 * launch (tracked in T-099).
 */
import { CONTACT } from "./contact";

export interface LegalSection {
  readonly heading: string;
  readonly paragraphs: readonly string[];
}

export interface LegalDoc {
  readonly title: string;
  readonly summary: string;
  readonly updated: string;
  readonly sections: readonly LegalSection[];
}

export const LEGAL_UPDATED = "30 November 2026";

export const PRIVACY: LegalDoc = {
  title: "Privacy policy",
  summary:
    "We collect only what we need to pick up, deliver and pay for parcels, protect it, and never sell it.",
  updated: LEGAL_UPDATED,
  sections: [
    {
      heading: "Who we are",
      paragraphs: [
        `Raftaar Express is a courier service in Pakistan. Questions about your data: ${CONTACT.email} or ${CONTACT.phoneDisplay}.`,
      ],
    },
    {
      heading: "What we collect",
      paragraphs: [
        "Sellers: name, email, mobile number, business name, pickup address, CNIC photos for identity checks, and a payout bank or wallet account.",
        "Parcel recipients: name, mobile number and delivery address, given to us by the seller who books the parcel.",
        "Riders: identity and vehicle documents needed to verify them before they take work.",
        "Everyone: basic technical data such as the time and type of request, used to keep the service secure and to stop abuse.",
      ],
    },
    {
      heading: "How we protect it",
      paragraphs: [
        "For a CNIC we keep only the last four digits and a one-way fingerprint used to stop duplicate accounts; the full number is not stored as text.",
        "Full bank and wallet account numbers are kept in an encrypted vault. Screens and messages show only the last four digits.",
        "CNIC photos are in private storage that only the seller and our verification staff can open. All traffic uses HTTPS.",
        "Every staff action on an account is recorded in an audit log.",
      ],
    },
    {
      heading: "How we use it",
      paragraphs: [
        "To verify sellers and riders, book, pick up, track and deliver parcels, collect cash on delivery, pay sellers, answer complaints, and meet legal and tax duties.",
        "Public tracking shows only the parcel status and city, never the recipient's full name, phone or address.",
      ],
    },
    {
      heading: "Who we share it with",
      paragraphs: [
        "Only with the services that run our platform (database and hosting, email delivery) and with authorities when the law requires it. We do not sell or rent personal data.",
      ],
    },
    {
      heading: "Cookies",
      paragraphs: [
        "We use only essential cookies that keep you signed in. We do not use advertising or tracking cookies, so there is nothing to accept or refuse.",
      ],
    },
    {
      heading: "How long we keep it",
      paragraphs: [
        "Account data stays while the account is open. Parcel, payment and tax records are kept as long as Pakistani law requires, then deleted or anonymised.",
      ],
    },
    {
      heading: "Your choices",
      paragraphs: [
        `You can ask to see, correct or delete your data, or close your account, by writing to ${CONTACT.email}. We reply within 7 working days. Records we must keep by law are kept until that duty ends.`,
      ],
    },
  ],
};

export const TERMS: LegalDoc = {
  title: "Terms of service",
  summary:
    "The rules for sending parcels with Raftaar Express: what sellers agree to, how cash on delivery works, and what we promise in return.",
  updated: LEGAL_UPDATED,
  sections: [
    {
      heading: "Accounts",
      paragraphs: [
        "Sellers must give true details and pass identity checks before booking. One person or business may hold one seller account. We may pause an account that breaks these terms.",
      ],
    },
    {
      heading: "Booking and prices",
      paragraphs: [
        "The price shown when you book is the price you pay, based on the published rate card for the parcel's weight, size and route. The rate card in force on the booking date applies.",
      ],
    },
    {
      heading: "What you may not send",
      paragraphs: [
        "Anything illegal in Pakistan, weapons and ammunition, drugs, explosives or flammable items, cash and valuables such as jewellery, live animals, and anything packed so that it could harm people or other parcels. We may refuse or return a parcel that breaks this rule.",
      ],
    },
    {
      heading: "Cash on delivery",
      paragraphs: [
        "Each seller has a COD limit per parcel set by their account level (from Rs 10,000 for new sellers up to Rs 30,000). Orders above the limit must be split or prepaid.",
        "COD we collect is paid to your registered payout account on the published payout schedule, with a statement for every payment.",
      ],
    },
    {
      heading: "Delivery",
      paragraphs: [
        "A parcel counts as delivered when the recipient gives the delivery code or the rider records proof of delivery. If delivery fails, we retry or return the parcel as set out at booking.",
      ],
    },
    {
      heading: "Loss, damage and complaints",
      paragraphs: [
        `Report a problem from your seller account or at ${CONTACT.email}. Claims for loss or damage are settled under the cover chosen at booking and the rate card in force on that date.`,
      ],
    },
    {
      heading: "Changes and law",
      paragraphs: [
        "We may update these terms; the date above shows the latest version, and bookings follow the terms in force when they were made. These terms are governed by the laws of Pakistan.",
      ],
    },
  ],
};
