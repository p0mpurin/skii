"use client";

import { useState } from "react";
import { useUi } from "./app-language";
import { Button, Dialog, ErrorText, Field, exportFile } from "./ui";
import { errorMessage } from "@/lib/client";

type Summary = {
  count: number;
  duplicates: number;
  invalid: number;
  errors: { row: number; reason: string }[];
};

export function CustomerImport({
  close,
  demo,
}: {
  close: () => void;
  demo: boolean;
}) {
  const { tr } = useUi();
  const [file, setFile] = useState<File>();
  const [summary, setSummary] = useState<Summary>();
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");
  async function load(commit: boolean) {
    if (!file || busy) return;
    setBusy(true);
    setError("");
    try {
      if (file.size > 2000000)
        throw new Error("Choose a CSV file smaller than 2 MB.");
      const response = await fetch(
        "/api/migration/customers?commit=" + commit,
        {
          method: "POST",
          body: await file.text(),
          headers: { "Content-Type": "text/csv; charset=utf-8" },
        },
      );
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      setSummary(result);
      setDone(commit);
    } catch (error) {
      setError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog title={tr("Import customer CSV")} onClose={close} drawer>
      <div className="dialog-form stack">
        {demo && (
          <p className="notice">
            {tr("Use sample customers in the shared demo.")}
          </p>
        )}
        <p>
          {tr(
            "Upload a customer export with separate first name, surname and email columns. Existing customers and invalid rows are skipped.",
          )}
        </p>
        <Button
          variant="outline"
          onClick={() =>
            exportFile(
              "skioffice-customer-template.csv",
              "first_name,last_name,email,phone,codice_fiscale,language\r\n",
              "text/csv;charset=utf-8",
            )
          }
        >
          {tr("Download CSV template")}
        </Button>
        <Field label={tr("Customer CSV")}>
          <input
            type="file"
            accept=".csv,text/csv,text/tab-separated-values"
            disabled={busy}
            onChange={(event) => {
              setFile(event.target.files?.[0]);
              setSummary(undefined);
              setDone(false);
              setError("");
            }}
          />
        </Field>
        <ErrorText error={error} />
        {summary && (
          <div className="notice" role="status">
            {tr(
              done
                ? "{count} customers imported"
                : "{count} customers ready to import",
              { count: summary.count },
            )}{" "}
            ·{" "}
            {tr("{duplicates} duplicates · {invalid} invalid rows", {
              duplicates: summary.duplicates,
              invalid: summary.invalid,
            })}
          </div>
        )}
        {summary?.errors.length ? (
          <ul>
            {summary.errors.map(({ row, reason }) => (
              <li key={row}>
                {tr("Row")} {row} · {tr(reason)}
              </li>
            ))}
          </ul>
        ) : null}
        <div className="dialog-actions">
          <Button
            variant="outline"
            disabled={busy || !file || done}
            onClick={() => void load(false)}
          >
            {tr("Preview CSV")}
          </Button>
          <Button
            disabled={busy || !summary?.count || done}
            onClick={() => void load(true)}
          >
            {tr("Import customers")}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
