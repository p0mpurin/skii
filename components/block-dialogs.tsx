"use client";
import { useState } from "react";
import { Trash2 } from "lucide-react";
import { useUi } from "@/components/app-language";
import {
  blockKinds,
  clock,
  formatDay,
  isPaidBlock,
  minutes,
  season,
  type Block,
  type BlockKind,
  type Snapshot,
} from "@/lib/model";
import { errorMessage, type Mutate } from "@/lib/client";
import { Button, Dialog, ErrorText, Field } from "./ui";

// Monday first, as the week is shown everywhere else.
const week = [1, 2, 3, 4, 5, 6, 0];
/** Any Monday, used only to name the weekdays in the chosen language. */
const MONDAY = 4;

export type BlockDraft = {
  instructorId?: string;
  from?: string;
  start?: number;
  end?: number;
  kind?: BlockKind;
};

function KindSelect({
  value,
  onChange,
}: {
  value: BlockKind;
  onChange: (kind: BlockKind) => void;
}) {
  const { tr } = useUi();
  return (
    <Field label={tr("Type of block")}>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value as BlockKind)}
      >
        {blockKinds.map((kind) => (
          <option key={kind} value={kind}>
            {tr(kind)}
            {isPaidBlock({ kind }) ? " · " + tr("paid") : ""}
          </option>
        ))}
      </select>
    </Field>
  );
}

/** Block one day or a whole period, only on the chosen weekdays. */
export function BlockTimeDialog({
  school,
  mutate,
  draft,
  onClose,
}: {
  school: Snapshot;
  mutate: Mutate;
  draft: BlockDraft;
  onClose: () => void;
}) {
  const { tr, language } = useUi();
  const today = school.settings.demoDate;
  const dates = season(school.settings, today);
  const [instructorId, setInstructorId] = useState(draft.instructorId ?? "");
  const [kind, setKind] = useState<BlockKind>(draft.kind ?? "Unavailable");
  const [from, setFrom] = useState(draft.from ?? today);
  const [to, setTo] = useState(draft.from ?? today);
  const [weekdays, setWeekdays] = useState<number[]>(week);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const instructors = school.instructors
    .filter((i) => i.active)
    .toSorted((a, b) => a.name.localeCompare(b.name));
  const time = (value: number) => clock(value);
  return (
    <Dialog
      title={tr("Block instructor time")}
      subtitle={tr("One day or a whole period. Weekdays can be skipped.")}
      onClose={onClose}
    >
      <form
        className="dialog-form"
        onSubmit={async (event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          setBusy(true);
          setError("");
          try {
            await mutate({
              type: "bulk-block",
              instructorId,
              kind,
              reason: String(data.get("reason") ?? ""),
              from,
              to: to < from ? from : to,
              weekdays,
              start: minutes(String(data.get("start"))),
              end: minutes(String(data.get("end"))),
            });
            onClose();
          } catch (err) {
            setError(errorMessage(err));
          } finally {
            setBusy(false);
          }
        }}
      >
        <div className="form-grid">
          <Field label={tr("Instructor")}>
            <select
              required
              value={instructorId}
              onChange={(e) => setInstructorId(e.target.value)}
            >
              <option value="">{tr("Choose an instructor")}</option>
              {instructors.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.name}
                </option>
              ))}
            </select>
          </Field>
          <KindSelect value={kind} onChange={setKind} />
          <Field label={tr("From")}>
            <input
              type="date"
              required
              min={dates.start}
              max={dates.end}
              value={from}
              onChange={(e) => {
                if (to < e.target.value || to === from) setTo(e.target.value);
                setFrom(e.target.value);
              }}
            />
          </Field>
          <Field label={tr("To")}>
            <input
              type="date"
              required
              min={from}
              max={dates.end}
              value={to}
              onChange={(e) => setTo(e.target.value)}
            />
          </Field>
          <Field label={tr("Start")}>
            <input
              name="start"
              type="time"
              step={900}
              required
              defaultValue={time(draft.start ?? school.settings.open)}
            />
          </Field>
          <Field label={tr("End")}>
            <input
              name="end"
              type="time"
              step={900}
              required
              defaultValue={time(draft.end ?? school.settings.close)}
            />
          </Field>
        </div>
        <fieldset className="weekday-picker">
          <legend>{tr("Days of the week")}</legend>
          {week.map((day) => (
            <label key={day}>
              <input
                type="checkbox"
                checked={weekdays.includes(day)}
                onChange={() =>
                  setWeekdays(
                    weekdays.includes(day)
                      ? weekdays.filter((d) => d !== day)
                      : [...weekdays, day],
                  )
                }
              />
              <span>
                {formatDay(
                  "2027-01-" +
                    String(MONDAY + ((day + 6) % 7)).padStart(2, "0"),
                  { weekday: "short" },
                  language,
                )}
              </span>
            </label>
          ))}
        </fieldset>
        <Field label={tr("Note")}>
          <input name="reason" maxLength={160} />
        </Field>
        <ErrorText error={error} />
        <footer className="dialog-actions">
          <Button variant="ghost" onClick={onClose}>
            {tr("Cancel")}
          </Button>
          <Button
            type="submit"
            disabled={busy || !instructorId || !weekdays.length}
          >
            {busy ? tr("Saving…") : tr("Block time")}
          </Button>
        </footer>
      </form>
    </Dialog>
  );
}

/** Open a block from the board: change it, give it to someone else, delete. */
export function EditBlockDialog({
  school,
  mutate,
  instructorId,
  block,
  onClose,
}: {
  school: Snapshot;
  mutate: Mutate;
  instructorId: string;
  block: Block;
  onClose: () => void;
}) {
  const { tr } = useUi();
  const [target, setTarget] = useState(instructorId);
  const [kind, setKind] = useState<BlockKind>(block.kind ?? "Unavailable");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function run(work: () => Promise<unknown>) {
    setBusy(true);
    setError("");
    try {
      await work();
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog title={tr("Edit block")} subtitle={block.reason} onClose={onClose}>
      <form
        className="dialog-form"
        onSubmit={(event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          const date = String(data.get("date"));
          const start = minutes(String(data.get("start")));
          const end = minutes(String(data.get("end")));
          const note = String(data.get("reason")).trim() || kind;
          void run(async () => {
            const result = await mutate({
              type: "move-block",
              instructorId,
              id: block.id,
              toInstructorId: target,
              date,
              start,
              end,
            });
            if (kind !== block.kind || note !== block.reason)
              await mutate({
                type: "absence",
                instructorId: target,
                block: { id: block.id, date, start, end, kind, reason: note },
              });
            return result;
          });
        }}
      >
        <div className="form-grid">
          <Field label={tr("Instructor")}>
            <select value={target} onChange={(e) => setTarget(e.target.value)}>
              {school.instructors
                .filter((i) => i.active)
                .toSorted((a, b) => a.name.localeCompare(b.name))
                .map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.name}
                  </option>
                ))}
            </select>
          </Field>
          <KindSelect value={kind} onChange={setKind} />
          <Field label={tr("Date")}>
            <input name="date" type="date" required defaultValue={block.date} />
          </Field>
          <Field label={tr("Note")}>
            <input name="reason" maxLength={160} defaultValue={block.reason} />
          </Field>
          <Field label={tr("Start")}>
            <input
              name="start"
              type="time"
              step={900}
              required
              defaultValue={clock(block.start)}
            />
          </Field>
          <Field label={tr("End")}>
            <input
              name="end"
              type="time"
              step={900}
              required
              defaultValue={clock(block.end)}
            />
          </Field>
        </div>
        <ErrorText error={error} />
        <footer className="dialog-actions">
          <Button
            variant="danger"
            disabled={busy}
            onClick={() =>
              void run(() =>
                mutate({
                  type: "remove-blocks",
                  instructorId,
                  ids: [block.id],
                }),
              )
            }
          >
            <Trash2 size={15} aria-hidden /> {tr("Delete block")}
          </Button>
          <Button type="submit" disabled={busy}>
            {busy ? tr("Saving…") : tr("Save")}
          </Button>
        </footer>
      </form>
    </Dialog>
  );
}

/** What to do with the cells just selected on the board. */
export function SelectionDialog({
  name,
  date,
  start,
  end,
  onBooking,
  onBlock,
  onClose,
}: {
  name: string;
  date: string;
  start: number;
  end: number;
  onBooking: () => void;
  onBlock: (kind: BlockKind) => void;
  onClose: () => void;
}) {
  const { tr, language } = useUi();
  return (
    <Dialog
      title={name}
      subtitle={
        formatDay(
          date,
          { weekday: "long", day: "numeric", month: "long" },
          language,
        ) +
        " · " +
        clock(start) +
        "–" +
        clock(end)
      }
      onClose={onClose}
    >
      <div className="dialog-form selection-menu">
        <Button onClick={onBooking}>{tr("New booking")}</Button>
        <p className="muted">{tr("Or block this time as")}</p>
        <div>
          {blockKinds.map((kind) => (
            <Button key={kind} variant="outline" onClick={() => onBlock(kind)}>
              <i
                className={
                  "block-swatch " + kind.toLowerCase().replace(" ", "-")
                }
                aria-hidden
              />
              {tr(kind)}
            </Button>
          ))}
        </div>
      </div>
    </Dialog>
  );
}
