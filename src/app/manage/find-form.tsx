"use client";

import { useActionState } from "react";

import { findAction } from "@/app/appointments/actions";
import { ErrorSummary } from "@/components/error-summary";
import { ErrorMessage } from "@/components/ui";
import { emptyFormState } from "@/lib/forms/types";

export function FindForm({ reference }: { reference?: string }) {
  const [state, action, pending] = useActionState(findAction, {
    ...emptyFormState,
    values: { reference: reference ?? "" },
  });
  const fields = [
    {
      name: "reference",
      label: "Appointment reference",
      hint: "For example, APT-001234",
      width: "max-w-[16ch]",
      autoComplete: "off",
    },
    {
      name: "email",
      label: "Email address",
      hint: "The email address you booked with",
      width: "max-w-md",
      autoComplete: "email",
    },
  ];
  const errors = fields
    .filter((f) => state.errors[f.name])
    .map((f) => ({ href: `#${f.name}`, message: state.errors[f.name] }));

  return (
    <>
      <ErrorSummary errors={errors} />
      <h1 className="mb-6 text-3xl font-bold sm:text-4xl">Find your appointment</h1>
      <form key={JSON.stringify(state.values)} action={action} noValidate className="space-y-6">
        {fields.map((f) => {
          const error = state.errors[f.name];
          return (
            <div
              key={f.name}
              className={`space-y-2 ${error ? "border-l-4 border-danger pl-4" : ""}`}
            >
              <label htmlFor={f.name} className="block text-xl font-bold">
                {f.label}
              </label>
              <p id={`${f.name}-hint`} className="text-muted">
                {f.hint}
              </p>
              <ErrorMessage id={`${f.name}-error`} error={error} />
              <input
                id={f.name}
                name={f.name}
                type={f.name === "email" ? "email" : "text"}
                autoComplete={f.autoComplete}
                spellCheck={false}
                defaultValue={state.values[f.name]}
                aria-describedby={`${f.name}-hint${error ? ` ${f.name}-error` : ""}`}
                aria-invalid={error ? true : undefined}
                className={`field w-full ${f.width}`}
              />
            </div>
          );
        })}
        <button type="submit" className="btn btn-primary" disabled={pending}>
          Find appointment
        </button>
      </form>
    </>
  );
}
