"use client";
import { useUi } from "@/components/app-language";
import { useState, type FormEvent } from "react";
import { FileText, MessageCircle, Phone } from "lucide-react";
import { type Person } from "@/lib/model";
import { errorMessage } from "@/lib/client";
import { Button, ErrorText, Field } from "./ui";
import { PersonFields } from "./booking";
import { ChatThread } from "./chat-thread";

export function GuestBooking({
  token,
  instructor,
  requested,
  people,
}: {
  token: string;
  instructor?: string;
  requested: ("phone" | "participants")[];
  people: Person[];
}) {
  const { tr } = useUi();
  const [open, setOpen] = useState(false);
  const [details, setDetails] = useState(people);
  const [complete, setComplete] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    setBusy(true);
    const data = new FormData(e.currentTarget);
    try {
      const response = await fetch("/api/guest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "details",
          token,
          phone: requested.includes("phone")
            ? String(data.get("phone"))
            : undefined,
          people: requested.includes("participants") ? details : undefined,
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      setComplete(true);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="guest-extras no-print">
      {requested.length > 0 && !complete && (
        <section className="panel">
          <header className="panel-header">
            <div>
              <h2>{tr("Complete your booking details")}</h2>
              <p>{tr("The ski school requested the information below.")}</p>
            </div>
            <span className="tile-icon blue">
              <Phone size={16} />
            </span>
          </header>
          <form className="dialog-form" onSubmit={save}>
            {requested.includes("phone") && (
              <Field label={tr("Phone number")}>
                <input
                  name="phone"
                  type="tel"
                  autoComplete="tel"
                  minLength={6}
                  maxLength={50}
                  required
                />
              </Field>
            )}
            {requested.includes("participants") &&
              details.map((person, i) => (
                <PersonFields
                  key={i}
                  index={i}
                  person={person}
                  onChange={(p) =>
                    setDetails(details.map((x, j) => (i === j ? p : x)))
                  }
                />
              ))}
            <ErrorText error={error} />
            <Button type="submit" disabled={busy}>
              {busy ? tr("Sending…") : tr("Send details")}
            </Button>
          </form>
        </section>
      )}
      {complete && (
        <div className="notice" role="status">
          <FileText size={16} /> {tr("Details sent to the ski school.")}
        </div>
      )}
      {instructor &&
        (open ? (
          <ChatThread
            name={instructor}
            endpoint={"/api/guest?token=" + encodeURIComponent(token)}
            meetupEndpoint={"/api/meetup?token=" + encodeURIComponent(token)}
            payload={{ type: "message", token }}
            side="student"
          />
        ) : (
          <Button variant="outline" onClick={() => setOpen(true)}>
            <MessageCircle size={16} />{" "}
            {tr("Message {name}", { name: instructor })} {tr("· Meet-up map")}
          </Button>
        ))}
    </div>
  );
}

export function PrintReceipt() {
  const { tr } = useUi();
  return (
    <Button className="no-print" onClick={() => window.print()}>
      <FileText size={16} /> {tr("Print / save PDF")}
    </Button>
  );
}
