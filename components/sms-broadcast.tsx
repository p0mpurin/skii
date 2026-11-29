"use client";

import { useState } from "react";
import type { Snapshot } from "@/lib/model";
import { useUi } from "./app-language";
import { Button, ErrorText, Field } from "./ui";

type Preview = { count: number; demo: boolean; configured: boolean };
export function SmsBroadcast({ school }: { school: Snapshot }) {
  const { tr } = useUi();
  const [date, setDate] = useState(school.settings.demoDate);
  const [locationId, setLocationId] = useState("");
  const [message, setMessage] = useState("");
  const [preview, setPreview] = useState<Preview>();
  const [id, setId] = useState("");
  const [result, setResult] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  function invalidate() {
    setPreview(undefined);
    setResult("");
    setId("");
  }
  async function send(confirm: boolean) {
    setBusy(true);
    setError("");
    try {
      const broadcastId = id || crypto.randomUUID();
      setId(broadcastId);
      const response = await fetch("/api/communications/sms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: broadcastId,
          date,
          locationId,
          message,
          confirmedCount: confirm ? preview?.count : undefined,
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      if (confirm) {
        setResult(
          data.sent === undefined
            ? tr("Broadcast already submitted")
            : tr(
                data.demo
                  ? "{sent} messages simulated"
                  : "{sent} submitted · {failed} unconfirmed",
                data,
              ),
        );
        setPreview(undefined);
        setMessage("");
      } else setPreview(data);
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "Unable to send the booking update.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <details className="panel settings-panel sms-broadcast">
      <summary>{tr("Booking SMS broadcast")}</summary>
      <div className="stack">
        <p className="muted">
          {tr(
            "Send a lesson update to customers who agreed to receive booking SMS.",
          )}
        </p>
        <div className="form-grid">
          <Field label={tr("Lesson date")}>
            <input
              type="date"
              value={date}
              onChange={(e) => {
                setDate(e.target.value);
                invalidate();
              }}
            />
          </Field>
          <Field label={tr("Location")}>
            <select
              value={locationId}
              onChange={(e) => {
                setLocationId(e.target.value);
                invalidate();
              }}
            >
              <option value="">{tr("All locations")}</option>
              {school.settings.locations.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label={tr("SMS message")} wide>
            <textarea
              rows={2}
              maxLength={240}
              value={message}
              onChange={(e) => {
                setMessage(e.target.value);
                invalidate();
              }}
            />
          </Field>
        </div>
        <ErrorText error={error} />
        {result && (
          <p className="notice" role="status">
            {result}
          </p>
        )}
        {preview && (
          <p className="notice" role="status">
            {tr("{count} opted-in phone numbers", { count: preview.count })}
            {!preview.demo &&
              !preview.configured &&
              " · " + tr("Configure the school’s SMS provider first.")}
            {preview.count > 50 &&
              " · " + tr("Choose a location with at most 50 recipients.")}
          </p>
        )}
        <div className="heading-actions">
          <Button
            variant="outline"
            disabled={busy || !message.trim() || !date}
            onClick={() => void send(false)}
          >
            {tr("Preview recipients")}
          </Button>
          {preview && (
            <Button
              disabled={
                busy ||
                !preview.count ||
                preview.count > 50 ||
                (!preview.demo && !preview.configured)
              }
              onClick={() => void send(true)}
            >
              {tr(preview.demo ? "Simulate SMS" : "Send booking update")}
            </Button>
          )}
        </div>
      </div>
    </details>
  );
}
