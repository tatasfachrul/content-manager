import {
  useId,
  type InputHTMLAttributes,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from "react";

interface FieldWrapperProps {
  label?: string;
  hint?: string;
  error?: string;
  required?: boolean;
  htmlFor: string;
  hintId?: string;
  errorId?: string;
  children: React.ReactNode;
}

const BASE_CONTROL_CLASSES =
  "w-full rounded-[8px] bg-surface border border-border-control px-3 py-2.5 text-sm leading-[1.5] text-text-primary placeholder:text-text-muted transition-colors duration-150 ease-out hover:border-border-control-hover disabled:opacity-50";

function FieldWrapper({
  label,
  hint,
  error,
  required,
  htmlFor,
  hintId,
  errorId,
  children,
}: FieldWrapperProps) {
  return (
    <div className="flex flex-col gap-1.5">
      {label ? (
        <label
          htmlFor={htmlFor}
          className="text-xs font-medium leading-[1.3] text-text-secondary"
        >
          {label}
          {required ? (
            <span className="ml-1 text-status-failed-icon" aria-hidden="true">
              *
            </span>
          ) : null}
        </label>
      ) : null}
      {children}
      {error ? (
        <p
          id={errorId}
          role="alert"
          className="text-xs leading-[1.4] text-status-failed-fg"
        >
          {error}
        </p>
      ) : hint ? (
        <p id={hintId} className="text-xs leading-[1.4] text-text-muted">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  hint?: string;
  error?: string;
}

export function Input({
  label,
  hint,
  error,
  id,
  required,
  className = "",
  "aria-describedby": ariaDescribedBy,
  ...props
}: InputProps) {
  const generatedId = useId();
  const fieldId = id ?? generatedId;
  const hintId = hint ? `${fieldId}-hint` : undefined;
  const errorId = error ? `${fieldId}-error` : undefined;
  const describedBy =
    [ariaDescribedBy, error ? errorId : hintId].filter(Boolean).join(" ") ||
    undefined;

  return (
    <FieldWrapper
      label={label}
      hint={hint}
      error={error}
      required={required}
      htmlFor={fieldId}
      hintId={hintId}
      errorId={errorId}
    >
      <input
        id={fieldId}
        required={required}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        className={[
          BASE_CONTROL_CLASSES,
          "min-h-11 lg:min-h-10",
          error ? "border-status-failed-icon" : "",
          className,
        ]
          .filter(Boolean)
          .join(" ")}
        {...props}
      />
    </FieldWrapper>
  );
}

export interface TextareaProps
  extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  hint?: string;
  error?: string;
}

export function Textarea({
  label,
  hint,
  error,
  id,
  required,
  rows = 4,
  className = "",
  "aria-describedby": ariaDescribedBy,
  ...props
}: TextareaProps) {
  const generatedId = useId();
  const fieldId = id ?? generatedId;
  const hintId = hint ? `${fieldId}-hint` : undefined;
  const errorId = error ? `${fieldId}-error` : undefined;
  const describedBy =
    [ariaDescribedBy, error ? errorId : hintId].filter(Boolean).join(" ") ||
    undefined;

  return (
    <FieldWrapper
      label={label}
      hint={hint}
      error={error}
      required={required}
      htmlFor={fieldId}
      hintId={hintId}
      errorId={errorId}
    >
      <textarea
        id={fieldId}
        rows={rows}
        required={required}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        className={[
          BASE_CONTROL_CLASSES,
          "leading-[1.6] resize-y",
          error ? "border-status-failed-icon" : "",
          className,
        ]
          .filter(Boolean)
          .join(" ")}
        {...props}
      />
    </FieldWrapper>
  );
}

export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  hint?: string;
  error?: string;
}

export function Select({
  label,
  hint,
  error,
  id,
  required,
  className = "",
  "aria-describedby": ariaDescribedBy,
  children,
  ...props
}: SelectProps) {
  const generatedId = useId();
  const fieldId = id ?? generatedId;
  const hintId = hint ? `${fieldId}-hint` : undefined;
  const errorId = error ? `${fieldId}-error` : undefined;
  const describedBy =
    [ariaDescribedBy, error ? errorId : hintId].filter(Boolean).join(" ") ||
    undefined;

  return (
    <FieldWrapper
      label={label}
      hint={hint}
      error={error}
      required={required}
      htmlFor={fieldId}
      hintId={hintId}
      errorId={errorId}
    >
      <select
        id={fieldId}
        required={required}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        className={[
          BASE_CONTROL_CLASSES,
          "min-h-11 lg:min-h-10",
          error ? "border-status-failed-icon" : "",
          className,
        ]
          .filter(Boolean)
          .join(" ")}
        {...props}
      >
        {children}
      </select>
    </FieldWrapper>
  );
}
