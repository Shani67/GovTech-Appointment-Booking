import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { cancelAction } from "@/app/appointments/actions";
import { BackLink, SummaryList } from "@/components/ui";
import { canChange } from "@/lib/booking/appointments";
import { now } from "@/lib/clock";
import { formatDateTime } from "@/lib/time";

import { loadOwnAppointment } from "../load";

export const metadata: Metadata = { title: "Cancel your appointment" };

type Props = { params: Promise<{ reference: string }> };

export default async function CancelPage({ params }: Props) {
  const { appointment: a, office, service } = await loadOwnAppointment((await params).reference);
  if (!canChange(a, now())) redirect(`/appointments/${a.reference}?error=cannot_cancel`);

  return (
    <div className="max-w-2xl">
      <BackLink href={`/appointments/${a.reference}`} />
      <h1 className="mt-6 mb-6 text-3xl font-bold sm:text-4xl">
        Are you sure you want to cancel this appointment?
      </h1>
      <SummaryList
        rows={[
          { key: "Reference", value: a.reference },
          { key: "Service", value: service.name },
          { key: "When", value: formatDateTime(a.startsAt) },
          { key: "Office", value: office.name },
        ]}
      />
      <p className="mb-6">
        Your time will be given to someone else. You can book again afterwards.
      </p>
      <form action={cancelAction} className="flex flex-wrap items-center gap-6">
        <input type="hidden" name="reference" value={a.reference} />
        <button
          type="submit"
          className="btn bg-danger text-white shadow-[#6b120c] hover:bg-[#8e1d17]"
        >
          Yes, cancel it
        </button>
        <Link href={`/appointments/${a.reference}`} className="link">
          No, keep it
        </Link>
      </form>
    </div>
  );
}
