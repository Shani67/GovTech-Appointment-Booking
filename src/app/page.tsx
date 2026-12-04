import Link from "next/link";

import { getDb } from "@/db";
import { services } from "@/db/schema";

export const dynamic = "force-dynamic";

export default async function StartPage() {
  const db = await getDb();
  const all = await db.select().from(services).orderBy(services.name);

  return (
    <div className="grid gap-12 lg:grid-cols-[2fr_1fr]">
      <div className="max-w-2xl space-y-6">
        <h1 className="text-4xl font-bold sm:text-5xl">Book an appointment at a council office</h1>
        <p>
          Book a time to visit a Lakeside Municipal Council office, so you do not have to queue. You
          can change or cancel your appointment until it starts.
        </p>
        <p>You can book an appointment for:</p>
        <ul className="list-disc space-y-1 pl-6">
          {all.map((service) => (
            <li key={service.id}>{service.name.charAt(0).toLowerCase() + service.name.slice(1)}</li>
          ))}
        </ul>
        <p>Booking takes about 2 minutes. You will need an email address.</p>
        <Link href="/book" className="btn btn-primary gap-3 text-xl">
          Start now
          <svg aria-hidden="true" focusable="false" width="17" height="19" viewBox="0 0 33 40">
            <path fill="currentColor" d="M0 0h13l20 20-20 20H0l20-20z" />
          </svg>
        </Link>

        <h2 className="pt-6 text-2xl font-bold">Already booked?</h2>
        <p>
          <Link href="/manage" className="link">
            Change or cancel your appointment
          </Link>{" "}
          with your reference and email address.
        </p>

        <h2 className="pt-2 text-2xl font-bold">On the day</h2>
        <p>
          Arrive 10 minutes early and give your reference at the reception desk. You will get a
          ticket number and be called to a counter in order.
        </p>
      </div>
      <aside aria-labelledby="related" className="border-t-4 border-brand pt-4 lg:self-start">
        <h2 id="related" className="mb-3 text-xl font-bold">
          Opening hours
        </h2>
        <p className="text-base">
          Monday to Friday, 9am to 4pm (closed 12:30pm to 1:30pm)
          <br />
          Saturday, 9am to 12 noon
        </p>
      </aside>
    </div>
  );
}
