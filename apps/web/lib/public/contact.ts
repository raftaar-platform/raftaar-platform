/**
 * Public business contact details. Business contacts only: no personal or customer data.
 * `email` is the general inbox used on the site, in videos and in ads (founder, 30 Nov 2026);
 * `founderEmail` appears only on the founder's card on the investors page.
 */
export const CONTACT = {
  founderName: "Muhammad Yousuf Umar",
  founderRole: "Founder & Chairman",
  email: "info@raftaarexpress.pk",
  founderEmail: "yousuf@raftaarexpress.pk",
  /**
   * Official company number (founder, 30 Nov 2026), international format. Empty hides the
   * call and WhatsApp buttons. The founder's personal number is not published.
   */
  phone: "+923176468573",
  /** How the number is shown to people. */
  phoneDisplay: "+92 317 6468573",
} as const;

export const mailto = (subject: string, to: string = CONTACT.email): string =>
  `mailto:${to}?subject=${encodeURIComponent(subject)}`;

export const whatsapp = (text: string): string =>
  `https://wa.me/${CONTACT.phone.replace(/[^0-9]/g, "")}?text=${encodeURIComponent(text)}`;

/** Official social media pages (founder, 30 Nov 2026). Tracking parameters removed. */
export const SOCIAL = [
  { name: "Facebook", href: "https://www.facebook.com/share/18dpYyvLqh/" },
  { name: "Instagram", href: "https://www.instagram.com/raftaarexpress50" },
  { name: "LinkedIn", href: "https://www.linkedin.com/company/raftaar-express/" },
  { name: "YouTube", href: "https://www.youtube.com/@raftaarexpress-s1g" },
  { name: "TikTok", href: "https://www.tiktok.com/@raftaar.express.o" },
] as const;

export const WEBSITE = "https://raftaarexpress.pk";

export interface TeamMember {
  readonly name: string;
  readonly role: string;
  readonly bio: string;
  /** Path under /public, or null to show initials until a photo is supplied. */
  readonly photo: string | null;
  readonly linkedin?: string;
}

/** Leadership shown on the investors page. Roles as given by the founder, 30 Nov 2026. */
export const TEAM: readonly TeamMember[] = [
  {
    name: "Muhammad Yousuf Umar",
    role: "Founder & Chairman",
    bio: "Started Raftaar Express after living the courier problem as an online seller, and has run it himself since the first parcel on 22 January 2026: operations, routes, riders, transport partners and the team. Leads the network, the money rules and the build of the platform.",
    photo: "/team/muhammad-yousuf.webp",
    linkedin: "https://www.linkedin.com/in/muhammad-yousuf-998128402",
  },
  {
    name: "Syed Wajahat Ali",
    role: "Strategic Partner, Operations & Strategy",
    bio: "Advises Raftaar Express on operations, partnerships and growth strategy, and supports the founder on scaling the network city by city.",
    photo: "/team/syed-wajahat-ali.webp",
    linkedin: "https://www.linkedin.com/in/syedwajahat-ali",
  },
];

export const initials = (name: string): string =>
  name
    .split(/\s+/)
    .filter((w) => /^[A-Za-z]/.test(w))
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("");
