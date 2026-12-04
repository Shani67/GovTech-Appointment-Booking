"use client";

import { useActionState } from "react";

import { bookAction } from "@/app/book/actions";
import { ErrorSummary } from "@/components/error-summary";
import { ErrorMessage } from "@/components/ui";
import { emptyFormState } from "@/lib/forms/types";

const fields = [
  { name: "name", label: "Full name", type: "text", autoComplete: "name", hint: undefined },
  {
    name: "email",
    label: "Email address",
    type: "email",
    autoComplete: "email",
    hint: "You will need this, with your reference, to change or cancel your appointment.",
  },
] as const;

export function DetailsForm({ slotId, children }: { slotId: number; children: React.ReactNode }) {
  const [state, action, pending] = useActionState(bookAction, emptyFormState);
  const errors = fields
    .filter((f) => state.errors[f.name])
    .map((f) => ({ href: `#${f.name}`, message: state.errors[f.name] }));

  return (
    <>
      <ErrorSummary errors={errors} />
      {children}
      <form key={JSON.stringify(state.values)} action={action} noValidate className="space-y-6">
        {/* A hidden input, not a bound argument, so the form also works without JavaScript. */}
        <input type="hidden" name="slot" value={slotId} />
        <h2 className="text-2xl font-bold">Your details</h2>
        {fields.map((f) => {
          const error = state.errors[f.name];
          const describedBy = [f.hint && `${f.name}-hint`, error && `${f.name}-error`]
            .filter(Boolean)
            .join(" ");
          return (
            <div
              key={f.name}
              className={`space-y-2 ${error ? "border-l-4 border-danger pl-4" : ""}`}
            >
              <label htmlFor={f.name} className="block text-xl font-bold">
                {f.label}
              </label>
              {f.hint && (
                <p id={`${f.name}-hint`} className="text-muted">
                  {f.hint}
                </p>
              )}
              <ErrorMessage id={`${f.name}-error`} error={error} />
              <input
                id={f.name}
                name={f.name}
                type={f.type}
                autoComplete={f.autoComplete}
                spellCheck={false}
                defaultValue={state.values[f.name]}
                aria-describedby={describedBy || undefined}
                aria-invalid={error ? true : undefined}
                className="field w-full max-w-md"
              />
            </div>
          );
        })}
        <button type="submit" className="btn btn-primary" disabled={pending}>
          {pending ? "Booking…" : "Book appointment"}
        </button>
      </form>
    </>
  );
}
