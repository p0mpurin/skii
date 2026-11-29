import { getIdentity } from "@/lib/auth";
import { invoiceXml } from "@/lib/fiscal-invoice";
import { failure, json } from "@/lib/http";
import { repository } from "@/lib/repository";

export async function GET(request: Request) {
  const actor = await getIdentity();
  if (actor?.role !== "owner" && actor?.role !== "finance")
    return json({ error: "Finance access is required." }, 403);
  try {
    const id = new URL(request.url).searchParams.get("id");
    const school = await repository.read();
    const invoice = school.office.invoices.find((item) => item.id === id);
    if (!invoice) return json({ error: "Invoice not found." }, 404);
    const { body, filename } = invoiceXml(school.settings, invoice);
    return new Response(body, {
      headers: {
        "Content-Type": "application/xml; charset=utf-8",
        "Content-Disposition": 'attachment; filename="' + filename + '"',
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    return failure(error);
  }
}
