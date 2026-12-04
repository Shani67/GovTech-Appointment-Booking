import type { Metadata } from "next";

import { ErrorSummary } from "@/components/error-summary";
import { Radios } from "@/components/radios";
import { BackLink, Step } from "@/components/ui";
import { getDb } from "@/db";
import { services } from "@/db/schema";
import { errorFromQuery, param } from "@/lib/booking/messages";

export const metadata: Metadata = { title: "Which service do you need?" };
export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function ChooseServicePage({ searchParams }: Props) {
  const params = await searchParams;
  const error = errorFromQuery(param(params.error));
  const db = await getDb();
  const all = await db.select().from(services).orderBy(services.name);

  return (
    <div className="max-w-2xl">
      <BackLink href="/" />
      <div className="mt-6">
        <ErrorSummary errors={error ? [{ href: `#${error.field}`, message: error.message }] : []} />
        {/* A GET form: each step is a plain web address, so Back always works. */}
        <form method="get" action="/book/office" noValidate>
          <Radios
            name="service"
            legend="Which service do you need?"
            heading={
              <h1 className="text-3xl font-bold sm:text-4xl">
                <Step n={1} />
                Which service do you need?
              </h1>
            }
            value={param(params.service)}
            error={error?.message}
            options={all.map((s) => ({ value: s.slug, label: s.name, hint: s.summary }))}
          />
          <button type="submit" className="btn btn-primary">
            Continue
          </button>
        </form>
      </div>
    </div>
  );
}
