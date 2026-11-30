/**
 * Public business contact details (shown on the investors page). Business contacts only:
 * no personal or customer data. Add the phone number when the founder confirms it.
 */
export const CONTACT = {
  founderName: "Muhammad Yousuf",
  founderRole: "Founder & CEO",
  email: "yousuf@raftaarexpress.pk",
  /** International format, e.g. "+923001234567". Empty hides the call and WhatsApp buttons. */
  phone: "+923035969195",
} as const;

export const mailto = (subject: string): string =>
  `mailto:${CONTACT.email}?subject=${encodeURIComponent(subject)}`;

export const whatsapp = (text: string): string =>
  `https://wa.me/${CONTACT.phone.replace(/[^0-9]/g, "")}?text=${encodeURIComponent(text)}`;
