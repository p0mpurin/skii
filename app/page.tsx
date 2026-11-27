import { Admin } from "@/components/admin";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ view?: string; filter?: string }>;
}) {
  const query = await searchParams;
  return <Admin initialView={query.view} initialFilter={query.filter} />;
}
