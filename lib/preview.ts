import "server-only";
import { getTransactions, listDatasets } from "./services/datasets";

/** The default dataset, trimmed to what the builder's live preview needs. */
export async function previewDataset() {
  const dataset = (await listDatasets()).find((d) => d.is_default);
  if (!dataset) return null;
  const transactions = (await getTransactions(dataset.id)).map((t) => ({ id: t.reference, vendor: t.vendor, category: t.category, department: t.department, amountMinor: t.amount_minor }));
  return { name: dataset.name, transactions };
}
