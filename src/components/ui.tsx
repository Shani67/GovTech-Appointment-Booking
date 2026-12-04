import Link from "next/link";

import type { AppointmentStatus } from "@/db/schema";

export function BackLink({
  href,
  children = "Back",
}: {
  href: string;
  children?: React.ReactNode;
}) {
  return (
    <Link href={href} className="back-link">
      {children}
    </Link>
  );
}

export const statusLabels: Record<AppointmentStatus, string> = {
  booked: "Booked",
  checked_in: "Waiting",
  serving: "Being served",
  completed: "Completed",
  cancelled: "Cancelled",
  no_show: "Missed",
};

const tagStyles: Record<AppointmentStatus, string> = {
  booked: "bg-sky-100 text-sky-950",
  checked_in: "bg-amber-100 text-amber-950",
  serving: "bg-green-100 text-green-950",
  completed: "bg-slate-200 text-slate-900",
  cancelled: "bg-slate-200 text-slate-900",
  no_show: "bg-red-100 text-red-950",
};

export function StatusTag({ status }: { status: AppointmentStatus }) {
  return <strong className={`tag ${tagStyles[status]}`}>{statusLabels[status]}</strong>;
}

export type SummaryRow = {
  key: string;
  value: React.ReactNode;
  href?: string;
  hiddenLabel?: string;
};

export function SummaryList({ rows }: { rows: SummaryRow[] }) {
  return (
    <dl className="mb-8 divide-y divide-border border-y border-border">
      {rows.map((row) => (
        <div key={row.key} className="grid gap-1 py-3 sm:grid-cols-[1fr_1.5fr_auto] sm:gap-4">
          <dt className="font-bold">{row.key}</dt>
          <dd className="break-words whitespace-pre-line">{row.value}</dd>
          {row.href && (
            <dd>
              <Link href={row.href} className="link">
                Change<span className="sr-only"> {row.hiddenLabel ?? row.key.toLowerCase()}</span>
              </Link>
            </dd>
          )}
        </div>
      ))}
    </dl>
  );
}

export function StatusMessage({
  children,
  kind = "success",
}: {
  children: React.ReactNode;
  kind?: "success" | "error";
}) {
  return (
    <div
      role={kind === "error" ? "alert" : "status"}
      className={`mb-6 border-l-8 bg-surface p-4 ${kind === "error" ? "border-danger" : "border-success"}`}
    >
      {children}
    </div>
  );
}

export function Step({ n, of = 4 }: { n: number; of?: number }) {
  return (
    <span className="mb-1 block text-xl font-normal text-muted">
      Step {n} of {of}
    </span>
  );
}

export function ErrorMessage({ id, error }: { id: string; error?: string }) {
  if (!error) return null;
  return (
    <p id={id} className="font-bold text-danger">
      <span className="sr-only">Error:</span> {error}
    </p>
  );
}

export function DocumentList({ text }: { text: string }) {
  return (
    <ul className="list-disc space-y-1 pl-6">
      {text
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line) => (
          <li key={line}>{line}</li>
        ))}
    </ul>
  );
}
