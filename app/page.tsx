import { Admin } from "@/components/admin";
import { getIdentity } from "@/lib/auth";
import { redirect } from "next/navigation";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ view?: string; filter?: string }>;
}) {
  const [query, actor] = await Promise.all([searchParams, getIdentity()]);
  if (!actor) redirect("/login");
  if (actor.role === "instructor") redirect("/instructor");
  return (
    <Admin
      initialView={query.view}
      initialFilter={query.filter}
      actor={actor}
    />
  );
}
