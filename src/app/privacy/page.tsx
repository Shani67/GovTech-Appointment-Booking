import type { Metadata } from "next";

export const metadata: Metadata = { title: "Privacy and cookies" };

export default function PrivacyPage() {
  return (
    <article className="max-w-2xl space-y-6">
      <h1 className="text-4xl font-bold">Privacy and cookies</h1>
      <p>
        This is a demonstration service. Do not enter real personal details. Use a made-up name and
        an email address such as <code>yourname@example.com</code>.
      </p>
      <h2 className="text-2xl font-bold">What we keep</h2>
      <p>
        Your name, email address and appointment, so staff can check you in and you can change or
        cancel it. We do not send emails.
      </p>
      <h2 className="text-2xl font-bold">Cookies</h2>
      <p>We use 2 essential cookies and no tracking or analytics cookies.</p>
      <ul className="list-disc space-y-1 pl-6">
        <li>
          <code>apt_access</code> remembers which appointments this browser may open, for 30 days.
        </li>
        <li>
          <code>apt_staff_session</code> keeps council staff signed in, for up to 8 hours.
        </li>
      </ul>
    </article>
  );
}
