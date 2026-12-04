import type { Metadata } from "next";

import { BackLink } from "@/components/ui";
import { param } from "@/lib/booking/messages";

import { FindForm } from "./find-form";

export const metadata: Metadata = { title: "Find your appointment" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function ManagePage({ searchParams }: Props) {
  const reference = param((await searchParams).reference);
  return (
    <div className="max-w-2xl">
      <BackLink href="/" />
      <div className="mt-6">
        <FindForm reference={reference?.slice(0, 20)} />
      </div>
    </div>
  );
}
