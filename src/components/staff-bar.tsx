import Link from "next/link";

import { signOutAction } from "@/app/staff/actions";
import type { StaffMember } from "@/lib/staff/auth";

export function StaffBar({ staff, current }: { staff: StaffMember; current: "queue" | "slots" }) {
  const links = [
    { href: "/staff", label: "Today's queue", key: "queue" },
    ...(staff.role === "manager"
      ? [{ href: "/staff/slots", label: "Times and places", key: "slots" }]
      : []),
  ];
  return (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-4 border-b border-border pb-4">
      <nav aria-label="Staff">
        <ul className="flex flex-wrap gap-x-6 gap-y-2">
          {links.map((l) => (
            <li key={l.key}>
              <Link
                href={l.href}
                aria-current={l.key === current ? "page" : undefined}
                className={`link font-bold ${l.key === current ? "decoration-[3px]" : ""}`}
              >
                {l.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <div className="flex flex-wrap items-center gap-4">
        <p>
          <strong>{staff.name}</strong>,{" "}
          {staff.role === "manager" ? "office manager" : "counter officer"}
        </p>
        <form action={signOutAction}>
          <button type="submit" className="btn btn-secondary btn-small">
            Sign out
          </button>
        </form>
      </div>
    </div>
  );
}
