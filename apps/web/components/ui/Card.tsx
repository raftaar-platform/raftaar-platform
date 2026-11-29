import type { ReactNode } from "react";

interface CardProps {
  readonly children: ReactNode;
  readonly tone?: "plain" | "brand" | "muted";
  readonly title?: string;
}

/** Content never spills out: cards shrink with the screen and wrap long words. */
export function Card({ children, tone = "plain", title }: CardProps) {
  return (
    <section className={`rx-card rx-card--${tone}`} aria-label={title}>
      {title ? <h3 className="rx-card__title">{title}</h3> : null}
      {children}
    </section>
  );
}
