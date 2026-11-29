"use client";
import { useUi } from "@/components/app-language";
import { useState } from "react";
import { Bell, Check, Mail, Play } from "lucide-react";
import { formatDay, type Snapshot } from "@/lib/model";
import { errorMessage } from "@/lib/client";
import { Badge, Button, Dialog, Empty, ErrorText } from "./ui";
const names = {
  confirmation: "Booking confirmation",
  reminder: "Lesson reminder",
  "missing-information": "Missing information",
  "schedule-updated": "Schedule update",
};
export function EmailCenter({
  school,
  canSimulate,
  onRefresh,
  onClose,
}: {
  school: Snapshot;
  canSimulate: boolean;
  onRefresh: () => Promise<void>;
  onClose: () => void;
}) {
  const { tr, language } = useUi();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState("");
  const mail = school.office.notifications
    .toSorted((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 80);
  return (
    <Dialog
      title={tr("Email activity")}
      subtitle={tr("Booking confirmations, reminders and information requests")}
      onClose={onClose}
      drawer
    >
      <div className="dialog-form">
        {canSimulate && (
          <Button
            variant="outline"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              setError("");
              setResult("");
              try {
                const res = await fetch("/api/jobs/notifications", {
                  method: "POST",
                });
                const data = await res.json();
                if (!res.ok) throw new Error(data.error);
                await onRefresh();
                setResult(data.processed + " demo emails processed.");
              } catch (e) {
                setError(errorMessage(e));
              } finally {
                setBusy(false);
              }
            }}
          >
            <Play size={15} /> {tr("Run demo emails")}
          </Button>
        )}
        {result && (
          <div className="notice" role="status">
            <Check size={16} />
            {tr(result)}
          </div>
        )}
        <ErrorText error={error} />
        {mail.length ? (
          mail.map((n) => (
            <div className="mail-row" key={n.id}>
              <span className="tile-icon blue">
                {n.kind === "reminder" ? (
                  <Bell size={16} />
                ) : (
                  <Mail size={16} />
                )}
              </span>
              <div>
                <strong>{tr(names[n.kind])}</strong>
                <small>
                  {n.reservationId} ·{" "}
                  {formatDay(n.dueAt.slice(0, 10), undefined, language)} ·{" "}
                  {n.language.toUpperCase()}
                </small>
              </div>
              <Badge value={n.completedAt ? "Completed" : n.status} />
            </div>
          ))
        ) : (
          <Empty title={tr("No booking emails yet")}>
            {tr("New bookings and customer updates will appear here.")}
          </Empty>
        )}
      </div>
    </Dialog>
  );
}
