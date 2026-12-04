import { sql } from "drizzle-orm";

import type { Db } from "@/db/types";

import { translateDatabaseError } from "./errors";

export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

/**
 * Runs booking work in one transaction. The staff member (if any) is passed to the
 * history trigger with set_config(..., true), which lasts only until the transaction ends.
 */
export async function inTransaction<T>(
  db: Db,
  actorStaffId: string | null,
  work: (tx: Tx) => Promise<T>,
): Promise<T> {
  try {
    return await db.transaction(async (tx) => {
      await tx.execute(sql`select set_config('app.actor_id', ${actorStaffId ?? ""}, true)`);
      return work(tx);
    });
  } catch (error) {
    translateDatabaseError(error);
  }
}
