/**
 * Public business contact details (shown on the investors page). Business contacts only:
 * no personal or customer data. Add the phone number when the founder confirms it.
 */
export const CONTACT = {
  founderName: "Muhammad Yousuf",
  founderRole: "Founder & Chairman",
  email: "yousuf@raftaarexpress.pk",
  /**
   * Official company number (founder, 30 Nov 2026), international format. Empty hides the
   * call and WhatsApp buttons. The founder's personal number is not published.
   */
  phone: "+923176468573",
} as const;

export const mailto = (subject: string): string =>
  `mailto:${CONTACT.email}?subject=${encodeURIComponent(subject)}`;

export const whatsapp = (text: string): string =>
  `https://wa.me/${CONTACT.phone.replace(/[^0-9]/g, "")}?text=${encodeURIComponent(text)}`;
