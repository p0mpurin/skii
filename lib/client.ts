import type {
  BookingInput,
  Mutation,
  PublicSchool,
  Snapshot,
  Voucher,
} from "./model";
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
export const fetchAdmin = () => schoolRequest<DashboardData>();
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
  });
export const checkout = (input: Omit<BookingInput, "source">, key: string) =>
  schoolRequest<{ voucher?: Voucher; redirectUrl?: string }>("?view=public", {
    method: "POST",
    headers: { "Content-Type": "application/json", "Idempotency-Key": key },
    body: JSON.stringify(input),
  });
export const errorMessage = (error: unknown) =>
  error instanceof Error
    ? error.message
    : "Something went wrong. Please retry.";
