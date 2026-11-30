"use client";

import { useState, type FormEvent } from "react";
import { minutes } from "@/lib/model";
import type { PilotData } from "@/lib/pilot-model";
import { errorMessage } from "@/lib/client";
import { useUi } from "./app-language";
import { Button, Dialog, ErrorText, Field } from "./ui";

type Report = PilotData["absenceReports"][number];

export function PilotAbsenceReport({
  day,
  today,
  onReport,
  onClose,
}: {
  day: string;
  today: string;
  onReport: (report: Report) => void;
  onClose: () => void;
}) {
  const { tr } = useUi();
  const [id, setId] = useState("");
  const [date, setDate] = useState(day < today ? today : day);
  const [partial, setPartial] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const reportId = id || crypto.randomUUID();
    setId(reportId);
    setSaving(true);
    setError("");
    try {
      const response = await fetch("/api/pilot/absence", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: reportId,
          date,
          hours: partial
            ? {
                start: minutes(String(form.get("from"))),
                end: minutes(String(form.get("to"))),
              }
            : undefined,
        }),
      });
      const report = await response.json();
      if (!response.ok) throw new Error(report.error);
      if ("BroadcastChannel" in window) {
        const channel = new BroadcastChannel("skioffice-school");
        channel.postMessage("instructor-absence");
        channel.close();
      }
      onReport(report);
    } catch (error) {
      setError(errorMessage(error));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog
      title={tr("Report my absence")}
      subtitle={tr(
        "The office will be notified and can arrange a replacement.",
      )}
      onClose={onClose}
    >
      <form className="dialog-form stack" onSubmit={save}>
        <Field label={tr("Date")}>
          <input
            type="date"
            name="date"
            min={today}
            value={date}
            required
            disabled={saving}
            onChange={(event) => {
              setDate(event.target.value);
              setId("");
            }}
          />
        </Field>
        <Field label={tr("Absence duration")}>
          <select
            value={partial ? "part" : "full"}
            disabled={saving}
            onChange={(event) => {
              setPartial(event.target.value === "part");
              setId("");
            }}
          >
            <option value="full">{tr("Whole shift")}</option>
            <option value="part">{tr("Part of my shift")}</option>
          </select>
        </Field>
        {partial && (
          <div className="form-grid">
            <Field label={tr("Start")}>
              <input
                type="time"
                name="from"
                required
                disabled={saving}
                onChange={() => setId("")}
              />
            </Field>
            <Field label={tr("End")}>
              <input
                type="time"
                name="to"
                required
                disabled={saving}
                onChange={() => setId("")}
              />
            </Field>
          </div>
        )}
        <ErrorText error={error} />
        <footer className="dialog-actions">
          <Button type="submit" disabled={saving}>
            {tr(saving ? "Saving…" : "Notify the office")}
          </Button>
        </footer>
      </form>
    </Dialog>
  );
}
