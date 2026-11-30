import Link from "next/link";
import type { ReactNode } from "react";

type Variant = "primary" | "brand" | "secondary" | "danger" | "ghost";
type Size = "md" | "lg";

interface Common {
  readonly children: ReactNode;
  readonly variant?: Variant;
  readonly size?: Size;
  readonly block?: boolean;
}

type ButtonProps = Common & {
  readonly href?: undefined;
  readonly type?: "button" | "submit";
  readonly disabled?: boolean;
  readonly onClick?: () => void;
};
type LinkProps = Common & { readonly href: string };

function cls(variant: Variant, size: Size, block: boolean): string {
  return [
    "rx-btn",
    `rx-btn--${variant}`,
    size === "lg" ? "rx-btn--lg" : "",
    block ? "rx-btn--block" : "",
  ]
    .filter(Boolean)
    .join(" ");
}

/** One button style for the whole app; renders a link when given href. */
export function Button(props: ButtonProps | LinkProps) {
  const { variant = "primary", size = "md", block = false, children } = props;
  if (props.href !== undefined) {
    return (
      <Link href={props.href} className={cls(variant, size, block)}>
        {children}
      </Link>
    );
  }
  return (
    <button
      type={props.type ?? "button"}
      className={cls(variant, size, block)}
      disabled={props.disabled}
      onClick={props.onClick}
    >
      {children}
    </button>
  );
}
