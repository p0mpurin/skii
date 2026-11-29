import { parse } from "csv-parse/sync";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { fullName, type Customer, type Snapshot } from "./model";
import { requireRule } from "./rules";

const fields = {
  firstName: ["firstname", "nome", "vorname"],
  lastName: ["lastname", "surname", "cognome", "nachname"],
  email: ["email", "mail", "indirizzoemail"],
  phone: ["phone", "telefono", "cellulare", "telefon"],
  taxCode: ["taxcode", "codicefiscale", "codfiscale", "cf", "steuernummer"],
  language: ["language", "lingua", "sprache"],
} as const;
const normalize = (text: string) =>
  text
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
const emailSchema = z.email().max(160);

export function readCustomerImport(text: string) {
  for (const delimiter of [",", ";", "\t"]) {
    try {
      const rows = parse(text, {
        bom: true,
        delimiter,
        trim: true,
        skip_empty_lines: true,
        max_record_size: 16384,
      }) as string[][];
      if (!rows.length || rows.length > 5001) continue;
      const headers = rows[0].map(normalize);
      const cols = Object.fromEntries(
        Object.entries(fields).map(([key, aliases]) => [
          key,
          headers.findIndex((header) =>
            (aliases as readonly string[]).includes(header),
          ),
        ]),
      ) as Record<keyof typeof fields, number>;
      if (cols.firstName < 0 || cols.lastName < 0 || cols.email < 0) continue;
      return rows.slice(1).map((row, index) => ({
        row: index + 2,
        ...Object.fromEntries(
          Object.entries(cols).map(([key, col]) => [
            key,
            row[col]?.trim() ?? "",
          ]),
        ),
      })) as (Record<keyof typeof fields, string> & { row: number })[];
    } catch {
      // Try the next common delimiter.
    }
  }
  requireRule(
    false,
    "CSV requires separate first name, surname and email columns, with at most 5,000 records.",
  );
}

export function importCustomers(
  school: Snapshot,
  rows: ReturnType<typeof readCustomerImport>,
  save: boolean,
) {
  const identity = (name: string, email: string) =>
    name.toLowerCase().trim() + "\n" + email.toLowerCase().trim();
  const identities = new Set(
    school.customers.map((c) => identity(c.name, c.email)),
  );
  const identitiesWithoutTaxCode = new Set(
    school.customers
      .filter((c) => !c.taxCode)
      .map((c) => identity(c.name, c.email)),
  );
  const taxCodes = new Set(
    school.customers.flatMap((c) =>
      c.taxCode ? [c.taxCode.toUpperCase()] : [],
    ),
  );
  const errors: { row: number; reason: string }[] = [];
  let duplicates = 0;
  const customers: Customer[] = [];
  for (const row of rows) {
    const named = fullName(row.firstName, row.lastName);
    const taxCode = row.taxCode.toUpperCase();
    if (
      !row.firstName ||
      !row.lastName ||
      named.name.length > 160 ||
      !emailSchema.safeParse(row.email).success ||
      row.phone.length > 50 ||
      (taxCode && !/^(?:[A-Z0-9]{16}|[0-9]{11})$/.test(taxCode))
    ) {
      errors.push({
        row: row.row,
        reason: "Invalid name, email, phone or codice fiscale.",
      });
      continue;
    }
    const key = identity(named.name, row.email);
    if (
      taxCode
        ? taxCodes.has(taxCode) || identitiesWithoutTaxCode.has(key)
        : identities.has(key)
    ) {
      duplicates++;
      continue;
    }
    identities.add(key);
    if (taxCode) taxCodes.add(taxCode);
    else identitiesWithoutTaxCode.add(key);
    const lang = row.language.toLowerCase().slice(0, 2);
    customers.push({
      ...named,
      id: randomUUID(),
      email: row.email,
      phone: row.phone,
      taxCode: taxCode || undefined,
      language: lang === "it" || lang === "de" ? lang : "en",
      notes: "",
      family: [],
    });
  }
  if (save && customers.length) {
    school.customers.push(...customers);
    school.activity.unshift({
      id: randomUUID(),
      title: "Customers imported",
      detail: String(customers.length),
      at: new Date().toISOString(),
    });
  }
  return {
    count: customers.length,
    duplicates,
    invalid: errors.length,
    errors: errors.slice(0, 30),
  };
}
