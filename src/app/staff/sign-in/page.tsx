import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { isDemoMode } from "@/db";
import { currentStaff } from "@/lib/session";

import { SignInForm } from "./sign-in-form";

export const metadata: Metadata = { title: "Staff sign in" };

const demoAccounts = [
  ["officer@council.example", "counter officer, Lakeside Civic Centre"],
  ["manager@council.example", "office manager, Lakeside Civic Centre"],
  ["northgate.officer@council.example", "counter officer, Northgate"],
];

export default async function SignInPage() {
  if (await currentStaff()) redirect("/staff");

  return (
    <div className="max-w-2xl pt-6">
      <h1 className="mb-6 text-3xl font-bold sm:text-4xl">Staff sign in</h1>
      {/* A portfolio demo, so reviewers are shown how to sign in. DEMO_MODE=false hides it. */}
      {isDemoMode && (
        <div className="inset mb-8">
          <p className="mb-2 font-bold">Demo accounts</p>
          <ul className="list-disc space-y-1 pl-6">
            {demoAccounts.map(([email, role]) => (
              <li key={email}>
                {email} ({role})
              </li>
            ))}
          </ul>
          <p className="mt-2">
            Password: <code>{process.env.STAFF_DEMO_PASSWORD ?? "demo-password"}</code>
          </p>
        </div>
      )}
      <SignInForm />
    </div>
  );
}
