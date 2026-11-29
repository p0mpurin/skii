import { getIdentity } from "@/lib/auth";
import { importCustomers, readCustomerImport } from "@/lib/customer-import";
import { failure, json, sameOrigin } from "@/lib/http";
import { repository } from "@/lib/repository";

export async function POST(request: Request) {
  if (!sameOrigin(request))
    return json({ error: "Request origin is not allowed." }, 403);
  if ((await getIdentity())?.role !== "owner")
    return json({ error: "Owner access is required." }, 403);
  try {
    const data = await request.text();
    if (Buffer.byteLength(data) > 2000000)
      return json({ error: "Choose a CSV file smaller than 2 MB." }, 413);
    const rows = readCustomerImport(data);
    const commit = new URL(request.url).searchParams.get("commit") === "true";
    const result = commit
      ? await repository.transact((school) =>
          importCustomers(school, rows, true),
        )
      : importCustomers(await repository.read(), rows, false);
    return json(result);
  } catch (error) {
    return failure(error);
  }
}
