"use client";
import { useUi } from "@/components/app-language";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { MapPin, Send } from "lucide-react";
import type { ChatItem } from "@/lib/pilot-model";
import { errorMessage } from "@/lib/client";
import { Button, ErrorText } from "./ui";
import { MeetupMap } from "./meetup-map";

export function ChatThread({
  endpoint,
  meetupEndpoint,
  payload,
  name,
  side,
}: {
  endpoint: string;
  meetupEndpoint: string;
  payload: Record<string, string>;
  name: string;
  side: "instructor" | "student";
}) {
  const { tr, language } = useUi();
  const mapId = useId();
  const [mapOpen, setMapOpen] = useState(false);
  const [instructorName, setInstructorName] = useState(name);
  const [items, setItems] = useState<ChatItem[]>([]);
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [closed, setClosed] = useState(false);
  const key = useRef<string | undefined>(undefined);
  const revision = useRef(0);

  useEffect(() => {
    let active = true;
    async function refresh() {
      if (document.hidden) return;
      const version = revision.current;
      try {
        const res = await fetch(endpoint, { cache: "no-store" });
        if (!active) return;
        if (res.status === 401 || res.status === 403 || res.status === 404) {
          setItems([]);
          setClosed(true);
          return;
        }
        if (!res.ok) return;
        const data = await res.json();
        if (active && revision.current === version) {
          setItems(data.items);
          setClosed(side === "student" && !data.instructor);
          if (side === "student" && data.instructor)
            setInstructorName(data.instructor);
        }
      } catch {
        /* Keep the last thread while reconnecting. */
      }
    }
    const id = setInterval(refresh, 5000);
    void refresh();
    window.addEventListener("focus", refresh);
    return () => {
      active = false;
      clearInterval(id);
      window.removeEventListener("focus", refresh);
    };
  }, [endpoint, side]);

  async function send(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!text.trim() || busy) return;
    setBusy(true);
    setError("");
    revision.current++;
    key.current ??= crypto.randomUUID();
    try {
      const res = await fetch(endpoint.split("?")[0], {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...payload,
          text: text.trim(),
          id: key.current,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      revision.current++;
      setItems(data.items);
      setText("");
      key.current = undefined;
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="message-panel panel">
      <header className="panel-header">
        <div>
          <h2>{side === "student" ? instructorName : name}</h2>
          <p>{tr("Messages about this reservation")}</p>
        </div>
        {!closed && (
          <Button
            variant="outline"
            size="small"
            aria-expanded={mapOpen}
            aria-controls={mapOpen ? mapId : undefined}
            onClick={() => setMapOpen(!mapOpen)}
          >
            <MapPin size={15} /> {tr("Meet-up map")}
          </Button>
        )}
      </header>
      {mapOpen && !closed && (
        <MeetupMap
          id={mapId}
          endpoint={meetupEndpoint}
          otherName={name}
          side={side}
        />
      )}
      <div className="thread-items" aria-live="polite">
        {closed ? (
          <p className="thread-empty">
            {tr("This conversation is currently unavailable.")}
          </p>
        ) : items.length ? (
          items.map((m) => (
            <div
              className={"chat-bubble " + (m.from === side ? "mine" : "")}
              key={m.id}
            >
              <p>{m.text}</p>
              <time dateTime={m.at}>
                {new Intl.DateTimeFormat(
                  language === "en" ? "en-GB" : language,
                  {
                    timeZone: "Europe/Rome",
                    month: "short",
                    day: "numeric",
                    hour: "2-digit",
                    minute: "2-digit",
                  },
                ).format(new Date(m.at))}
              </time>
            </div>
          ))
        ) : (
          <p className="thread-empty">
            {tr("Start the conversation with a message.")}
          </p>
        )}
      </div>
      {!closed && (
        <form className="thread-compose" onSubmit={send}>
          <label className="sr-only" htmlFor="message-composer">
            {tr("Message")}
          </label>
          <textarea
            id="message-composer"
            placeholder={tr("Write a message…")}
            rows={1}
            maxLength={1600}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              key.current = undefined;
            }}
          />
          <Button
            type="submit"
            disabled={busy || !text.trim()}
            aria-label={tr("Send message")}
          >
            <Send size={18} aria-hidden />
          </Button>
          <ErrorText error={error} />
        </form>
      )}
    </section>
  );
}
