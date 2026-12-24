import { SOCIAL } from "../lib/public/contact";

/** Links to our official social pages. Plain labelled buttons; opens in a new tab. */
export function SocialLinks({
  label = "Follow Raftaar Express",
  tone = "light",
}: {
  label?: string;
  tone?: "light" | "dark";
}) {
  return (
    <nav aria-label={label} className={`rx-social ${tone === "dark" ? "rx-social--dark" : ""}`}>
      {SOCIAL.map((s) => (
        <a
          key={s.name}
          href={s.href}
          target="_blank"
          rel="noopener noreferrer"
          className="rx-social__link"
        >
          {s.name}
        </a>
      ))}
    </nav>
  );
}
