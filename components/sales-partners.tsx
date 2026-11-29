"use client";

import { useState, type FormEvent } from "react";
import { euro, type Snapshot } from "@/lib/model";
import type { SalesPartner } from "@/lib/office-model";
import { errorMessage, type Mutate } from "@/lib/client";
import { useUi } from "./app-language";
import { Button, Dialog, ErrorText, Field } from "./ui";

export function SalesPartners({
  school,
  mutate,
}: {
  school: Snapshot;
  mutate: Mutate;
}) {
  const { tr, language } = useUi();
  const [editing, setEditing] = useState<SalesPartner | "new">();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState("");
  const prior = typeof editing === "object" ? editing : undefined;
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setBusy(true);
    const form = new FormData(event.currentTarget);
    try {
      await mutate({
        type: "partner",
        partner: {
          id: prior?.id ?? crypto.randomUUID(),
          name: String(form.get("name")),
          active: !!form.get("active"),
          commissionPercent: Number(form.get("commission")),
        },
      });
      setEditing(undefined);
    } catch (error) {
      setError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }
  const sales = new Map<string, { count: number; commission: number }>();
  const paid = new Map<string, number>();
  for (const row of school.payments)
    paid.set(row.reservationId, (paid.get(row.reservationId) ?? 0) + row.cents);
  for (const reservation of school.reservations) {
    const partnership = reservation.salesPartner;
    if (!partnership) continue;
    const sum = sales.get(partnership.id) ?? { count: 0, commission: 0 };
    const amount = paid.get(reservation.id) ?? 0;
    if (amount <= 0) continue;
    sum.count++;
    sum.commission += Math.round(
      (amount * partnership.commissionPercent) / 100,
    );
    sales.set(partnership.id, sum);
  }
  async function copy(text: string, key: string) {
    setCopied("");
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
    } catch {
      setError("Clipboard is unavailable.");
    }
  }
  const storefront = () => new URL("/storefront", window.location.origin);
  return (
    <details className="panel settings-panel sms-broadcast">
      <summary>{tr("Hotel partners and website booking button")}</summary>
      <div className="stack">
        <div className="heading-actions">
          <Button
            variant="outline"
            onClick={() => {
              setError("");
              setEditing("new");
            }}
          >
            {tr("Add sales partner")}
          </Button>
          <Button
            variant="outline"
            onClick={() =>
              void copy(
                '<a class="wp-element-button" href="' +
                  storefront().href +
                  '">' +
                  tr("Book a lesson") +
                  "</a>",
                "wordpress",
              )
            }
          >
            {tr(
              copied === "wordpress"
                ? "Copied"
                : "Copy WordPress booking button",
            )}
          </Button>
        </div>
        {error && !editing && <ErrorText error={error} />}
        {(school.office.partners ?? []).map((partner) => (
          <div key={partner.id} className="settings-detail">
            <div>
              <strong>{partner.name}</strong>
              <small>
                {partner.commissionPercent}% ·{" "}
                {sales.get(partner.id)?.count ?? 0} {tr("Bookings")} ·{" "}
                {euro(sales.get(partner.id)?.commission ?? 0, language)}{" "}
                {tr("Commission accrued")}
              </small>
            </div>
            <div className="heading-actions">
              <Button
                size="small"
                variant="outline"
                onClick={() => {
                  setError("");
                  setEditing(partner);
                }}
              >
                {tr("Edit")}
              </Button>
              <Button
                size="small"
                variant="outline"
                disabled={!partner.active}
                onClick={() => {
                  const url = storefront();
                  url.searchParams.set("partner", partner.id);
                  void copy(url.href, partner.id);
                }}
              >
                {tr(copied === partner.id ? "Copied" : "Copy booking link")}
              </Button>
            </div>
          </div>
        ))}
        {editing && (
          <Dialog
            title={prior?.name ?? tr("Add sales partner")}
            onClose={() => setEditing(undefined)}
          >
            <form className="dialog-form stack" onSubmit={save}>
              <Field label={tr("Name")}>
                <input
                  name="name"
                  maxLength={160}
                  required
                  defaultValue={prior?.name}
                />
              </Field>
              <Field label={tr("Partner commission (%)")}>
                <input
                  name="commission"
                  type="number"
                  min="0"
                  max="100"
                  defaultValue={prior?.commissionPercent ?? 0}
                  required
                />
              </Field>
              <label className="check">
                <input
                  name="active"
                  type="checkbox"
                  defaultChecked={prior?.active ?? true}
                />{" "}
                {tr("Active")}
              </label>
              <ErrorText error={error} />
              <footer className="dialog-actions">
                <Button type="submit" disabled={busy}>
                  {tr("Save sales partner")}
                </Button>
              </footer>
            </form>
          </Dialog>
        )}
      </div>
    </details>
  );
}
