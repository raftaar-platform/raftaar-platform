import type { ReactNode } from "react";

interface FieldProps {
  readonly id: string;
  readonly label: string;
  readonly hint?: string;
  readonly error?: string;
  readonly children: ReactNode;
}

/** Label, control, hint and error, wired together for screen readers. */
export function Field({ id, label, hint, error, children }: FieldProps) {
  return (
    <div className="rx-field">
      <label htmlFor={id} className="rx-field__label">
        {label}
      </label>
      {children}
      {hint && !error ? (
        <p id={`${id}-hint`} className="rx-field__hint">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={`${id}-error`} className="rx-field__error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

interface InputProps {
  readonly id: string;
  readonly name?: string;
  readonly type?: "text" | "email" | "tel" | "number";
  readonly placeholder?: string;
  readonly defaultValue?: string;
  readonly invalid?: boolean;
  readonly describedBy?: string;
  readonly inputMode?: "text" | "numeric" | "tel" | "email" | "decimal";
  readonly maxLength?: number;
  readonly autoComplete?: string;
  readonly minLength?: number;
  readonly required?: boolean;
}

export function Input(p: InputProps) {
  return (
    <input
      id={p.id}
      name={p.name ?? p.id}
      type={p.type ?? "text"}
      placeholder={p.placeholder}
      defaultValue={p.defaultValue}
      inputMode={p.inputMode}
      maxLength={p.maxLength}
      autoComplete={p.autoComplete}
      minLength={p.minLength}
      required={p.required}
      aria-invalid={p.invalid ? true : undefined}
      aria-describedby={p.describedBy}
      className="rx-input"
    />
  );
}

interface SelectProps {
  readonly id: string;
  readonly name?: string;
  readonly options: readonly { readonly value: string; readonly label: string }[];
  readonly defaultValue?: string;
}

export function Select({ id, name, options, defaultValue }: SelectProps) {
  return (
    <select id={id} name={name ?? id} defaultValue={defaultValue} className="rx-input rx-select">
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}
