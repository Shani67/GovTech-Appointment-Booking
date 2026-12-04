import { ErrorMessage } from "./ui";

export type RadioOption = { value: string; label: string; hint?: string };

/**
 * A group of radios with the question as the legend (and page heading when `heading`).
 * The first radio has id={name}, so the error summary can link straight to it.
 */
export function Radios({
  name,
  legend,
  options,
  value,
  error,
  hint,
  heading,
}: {
  name: string;
  legend: React.ReactNode;
  options: RadioOption[];
  value?: string;
  error?: string;
  hint?: string;
  heading?: React.ReactNode;
}) {
  const describedBy = [hint && `${name}-hint`, error && `${name}-error`].filter(Boolean).join(" ");
  return (
    <div className={`mb-8 space-y-2 ${error ? "border-l-4 border-danger pl-4" : ""}`}>
      <fieldset aria-describedby={describedBy || undefined} className="space-y-3">
        <legend className="mb-3">
          {heading ?? <span className="text-xl font-bold">{legend}</span>}
        </legend>
        {hint && (
          <p id={`${name}-hint`} className="text-muted">
            {hint}
          </p>
        )}
        <ErrorMessage id={`${name}-error`} error={error} />
        {options.map((option, i) => {
          const id = i === 0 ? name : `${name}-${option.value}`;
          return (
            <div key={option.value} className="grid grid-cols-[2.5rem_1fr] items-center gap-x-3">
              <input
                type="radio"
                id={id}
                name={name}
                value={option.value}
                defaultChecked={value === option.value}
                aria-describedby={option.hint ? `${id}-hint` : undefined}
                className="radio"
              />
              <label htmlFor={id} className="cursor-pointer py-1">
                {option.label}
              </label>
              {option.hint && (
                <p id={`${id}-hint`} className="col-start-2 text-base text-muted">
                  {option.hint}
                </p>
              )}
            </div>
          );
        })}
      </fieldset>
    </div>
  );
}
