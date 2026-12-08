import type {
  BookingInput,
  Mutation,
  PublicSchool,
  Snapshot,
  Voucher,
} from "./model";
import { readOnlySchedule } from "./rules";
export type DashboardData = {
  snapshot: Snapshot;
  durability: "local" | "postgres" | "blob" | "temporary";
};
export type Result = {
  snapshot: Snapshot;
  message: string;
  id?: string;
  voucher?: Voucher;
};
export type Mutate = (action: Mutation) => Promise<Result>;
export async function schoolRequest<T>(
  query = "",
  init?: RequestInit,
): Promise<T> {
  const response = await fetch("/api/school" + query, {
    ...init,
    cache: "no-store",
  });
  const data = await response.json();
  if (response.status === 401 && !query) location.replace("/login");
  if (!response.ok)
    throw new Error(data.error ?? "The request could not be completed.");
  return data;
}
// Snapshots in the browser are never mutated, so they can carry a read index.
let lastAdmin: { tag: string; data: DashboardData } | null = null;
/**
 * Load the office data. When the server reports it unchanged (304), the same
 * object comes back, so React skips re-rendering the whole workspace.
 */
export async function fetchAdmin(): Promise<DashboardData> {
  const response = await fetch("/api/school", {
    cache: "no-store",
    headers: lastAdmin ? { "If-None-Match": lastAdmin.tag } : undefined,
  });
  if (response.status === 304 && lastAdmin) return lastAdmin.data;
  const data = await response.json();
  if (response.status === 401) location.replace("/login");
  if (!response.ok)
    throw new Error(data.error ?? "The request could not be completed.");
  readOnlySchedule(data.snapshot);
  const tag = response.headers.get("etag");
  lastAdmin = tag ? { tag, data } : null;
  return data;
}
export const fetchPublic = (partner = "") =>
  schoolRequest<PublicSchool>(
    "?view=public" + (partner ? "&partner=" + encodeURIComponent(partner) : ""),
  );
export const submitAdmin = (action: Mutation, key?: string) =>
  schoolRequest<Result>("", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(key ? { "Idempotency-Key": key } : {}),
    },
    body: JSON.stringify(action),
  }).then((result) => {
    if (result.snapshot) readOnlySchedule(result.snapshot);
    return result;
  });
export const checkout = (input: Omit<BookingInput, "source">, key: string) =>
  schoolRequest<{ voucher?: Voucher; redirectUrl?: string }>("?view=public", {
    method: "POST",
    headers: { "Content-Type": "application/json", "Idempotency-Key": key },
    body: JSON.stringify(input),
  });
export const checkoutCart = (
  cart: Omit<BookingInput, "source">[],
  key: string,
) =>
  schoolRequest<{ vouchers: Voucher[] }>("?view=public", {
    method: "POST",
    headers: { "Content-Type": "application/json", "Idempotency-Key": key },
    body: JSON.stringify({ cart }),
  });
export const errorMessage = (error: unknown) =>
  error instanceof Error
    ? error.message
    : "Something went wrong. Please retry.";
