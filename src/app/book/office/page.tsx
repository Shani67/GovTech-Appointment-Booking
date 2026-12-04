import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { ErrorSummary } from "@/components/error-summary";
import { Radios } from "@/components/radios";
import { BackLink, Step } from "@/components/ui";
import { getDb } from "@/db";
import { officesFor, serviceBySlug } from "@/lib/booking/lookup";
import { errorFromQuery, param } from "@/lib/booking/messages";

export const metadata: Metadata = { title: "Which office do you want to visit?" };
export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function ChooseOfficePage({ searchParams }: Props) {
  const params = await searchParams;
  const db = await getDb();
  const service = await serviceBySlug(db, param(params.service));
  if (!service) redirect("/book?error=choose_service");

  const offices = await officesFor(db, service.id);
  const error = errorFromQuery(param(params.error));

  return (
    <div className="max-w-2xl">
      <BackLink href={`/book?service=${service.slug}`} />
      <div className="mt-6">
        <ErrorSummary errors={error ? [{ href: `#${error.field}`, message: error.message }] : []} />
        <form method="get" action="/book/time" noValidate>
          <input type="hidden" name="service" value={service.slug} />
          <Radios
            name="office"
            legend="Which office do you want to visit?"
            heading={
              <h1 className="text-3xl font-bold sm:text-4xl">
                <Step n={2} />
                Which office do you want to visit?
              </h1>
            }
            hint={`These offices offer ${service.name.charAt(0).toLowerCase()}${service.name.slice(1)}.`}
            value={param(params.office)}
            error={error?.message}
            options={offices.map((o) => ({ value: o.slug, label: o.name, hint: o.address }))}
          />
          <button type="submit" className="btn btn-primary">
            Continue
          </button>
        </form>
      </div>
    </div>
  );
}
