import { Storefront } from "@/components/storefront";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ partner?: string }>;
}) {
  const { partner } = await searchParams;
  return (
    <Storefront
      partner={typeof partner === "string" ? partner.slice(0, 100) : ""}
    />
  );
}
