import type { Execution } from "@luxalgo/journal-core";
import { executions } from "@/db";

export function executionInputsOf(rows: (typeof executions.$inferSelect)[]): Execution[] {
  return rows.map((row) => ({
    id: row.id,
    accountId: row.accountId,
    symbol: row.symbol,
    side: row.side,
    quantity: row.quantity,
    price: row.price,
    fee: row.fee,
    executedAt: row.executedAt,
    assetClass: (row.assetClass ?? undefined) as Execution["assetClass"],
    source: row.source,
    importMetadata: row.importMetadataJson ? JSON.parse(row.importMetadataJson) : undefined,
  }));
}
