"use client";
import { X } from "lucide-react";
import { useUi } from "@/components/app-language";
import {
  clock,
  formatDay,
  type BookingInput,
  type Customer,
  type Person,
  type Snapshot,
} from "@/lib/model";
import { channelRate, price } from "@/lib/rules";
import { Button, Field } from "./ui";

export type CustomerDetails = {
  street: string;
  zip: string;
  city: string;
  country: string;
  hotel: string;
  nationality: string;
  privacy: boolean;
  marketing: boolean;
};

export const detailsOf = (c?: Customer): CustomerDetails => ({
  street: c?.address?.street ?? "",
  zip: c?.address?.zip ?? "",
  city: c?.address?.city ?? "",
  country: c?.address?.country ?? "",
  hotel: c?.hotel ?? "",
  nationality: c?.nationality ?? "",
  privacy: !!c?.consent?.privacyAt,
  marketing: !!c?.consent?.marketing,
});

/** Residence, stay and consent: what the register and the school ask for. */
export function CustomerDetailFields({
  school,
  value,
  consented,
  onChange,
}: {
  school: Snapshot;
  value: CustomerDetails;
  /** Consent already on file cannot be withdrawn from the till. */
  consented: boolean;
  onChange: (value: CustomerDetails) => void;
}) {
  const { tr } = useUi();
  const needsAddress = school.settings.requiredFields?.includes("address");
  const set = (patch: Partial<CustomerDetails>) =>
    onChange({ ...value, ...patch });
  const field = (
    key: "street" | "zip" | "city" | "country" | "hotel" | "nationality",
    label: string,
    required = false,
  ) => (
    <Field label={tr(label)}>
      <input
        required={required}
        maxLength={key === "hotel" ? 120 : 80}
        value={value[key]}
        onChange={(e) => set({ [key]: e.target.value })}
      />
    </Field>
  );
  return (
    <>
      <div className="form-grid">
        {field("street", "Street", needsAddress)}
        {field("zip", "Postal code")}
        {field("city", "Town", needsAddress)}
        {field("country", "Country")}
        {field("hotel", "Hotel or place of stay")}
        {field("nationality", "Nationality")}
      </div>
      <label className="check">
        <input
          type="checkbox"
          required={school.settings.requirePrivacy && !consented}
          disabled={consented}
          checked={value.privacy || consented}
          onChange={(e) => set({ privacy: e.target.checked })}
        />{" "}
        {tr("Privacy consent given")}
      </label>
      <label className="check">
        <input
          type="checkbox"
          checked={value.marketing}
          onChange={(e) => set({ marketing: e.target.checked })}
        />{" "}
        {tr("Agrees to news and offers")}
      </label>
    </>
  );
}

/** Saved family members, ticked to take part in this lesson. */
export function FamilyPicker({
  family,
  people,
  limit,
  onChange,
}: {
  family: Person[];
  people: Person[];
  limit: number;
  onChange: (people: Person[]) => void;
}) {
  const { tr } = useUi();
  if (!family.length) return null;
  const named = people.filter((p) => p.name.trim());
  return (
    <div className="family-picker" role="group" aria-label={tr("Family")}>
      <small>{tr("Family on file")}</small>
      {family.map((member) => {
        const chosen = people.some((p) => p.name === member.name);
        return (
          <button
            type="button"
            key={member.name}
            aria-pressed={chosen}
            disabled={!chosen && named.length >= limit}
            onClick={() => {
              if (chosen) {
                const rest = people.filter((p) => p.name !== member.name);
                onChange(rest.length ? rest : [{ ...member, name: "" }]);
              } else {
                const age = member.birthYear
                  ? new Date().getFullYear() - member.birthYear
                  : member.age;
                onChange([...named, { ...member, id: undefined, age }]);
              }
            }}
          >
            {member.name} · {member.age}
          </button>
        );
      })}
    </div>
  );
}

/** Price of one prepared line: lesson less discount, plus add-ons. */
export function lineTotal(school: Snapshot, item: BookingInput) {
  const course = school.courses.find((c) => c.id === item.courseId);
  const product = school.products.find((p) => p.id === item.productId);
  const lesson = course
    ? channelRate(course, course.price, item.source, course.sessions[0].date) *
      item.participants.length
    : product
      ? price(
          product,
          item.duration,
          item.participants.length,
          item.date,
          school.settings,
          item.source,
        )
      : 0;
  const extras = (item.extras ?? []).reduce(
    (sum, line) =>
      sum +
      line.quantity *
        (school.settings.services?.find((s) => s.id === line.serviceId)
          ?.price ?? 0),
    0,
  );
  return Math.max(0, lesson - (item.discount?.cents ?? 0)) + extras;
}

/** Lessons already added to this sale, paid together at the end. */
export function SaleLines({
  school,
  lines,
  money,
  onRemove,
}: {
  school: Snapshot;
  lines: BookingInput[];
  money: (cents: number) => string;
  onRemove: (index: number) => void;
}) {
  const { tr, language } = useUi();
  if (!lines.length) return null;
  return (
    <ul className="sale-lines" aria-label={tr("Lessons in this sale")}>
      {lines.map((item, index) => {
        const name =
          school.courses.find((c) => c.id === item.courseId)?.name ??
          school.products.find((p) => p.id === item.productId)?.name ??
          "";
        const instructor = school.instructors.find(
          (i) => i.id === item.instructorId,
        )?.name;
        return (
          <li key={index}>
            <span>
              <strong>
                {formatDay(
                  item.date,
                  { weekday: "short", day: "numeric", month: "short" },
                  language,
                )}{" "}
                · {clock(item.start)}–{clock(item.start + item.duration)}
              </strong>
              <small>
                {name}
                {instructor ? " · " + instructor : ""} ·{" "}
                {item.participants.map((p) => p.name).join(", ")}
              </small>
            </span>
            <strong>{money(lineTotal(school, item))}</strong>
            <Button
              variant="ghost"
              size="icon"
              aria-label={tr("Remove from sale")}
              onClick={() => onRemove(index)}
            >
              <X size={15} />
            </Button>
          </li>
        );
      })}
    </ul>
  );
}

/** A slip for the instructor: days, times, headcount and meeting point. */
export function printInstructorTicket(
  school: Snapshot,
  reservationId: string,
  tr: (text: string) => string,
  language: "en" | "it" | "de",
) {
  const first = school.reservations.find((r) => r.id === reservationId);
  if (!first) return;
  const lessons = school.reservations
    .filter(
      (r) => r.id === first.id || (!!first.saleId && r.saleId === first.saleId),
    )
    .sort((a, b) => a.date.localeCompare(b.date) || a.start - b.start);
  const safe = (text: string) =>
    text.replace(
      /[&<>"]/g,
      (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!,
    );
  const instructors = [...new Set(lessons.map((r) => r.instructorId ?? ""))];
  const body = instructors
    .map((id) => {
      const rows = lessons
        .filter((r) => (r.instructorId ?? "") === id)
        .map((r) => {
          const place = school.settings.locations.find(
            (l) => l.id === r.locationId,
          );
          return (
            "<tr><td>" +
            safe(
              formatDay(
                r.date,
                { weekday: "short", day: "numeric", month: "short" },
                language,
              ),
            ) +
            "</td><td>" +
            clock(r.start) +
            "–" +
            clock(r.start + r.duration) +
            "</td><td>" +
            r.participants.length +
            "<br><small>" +
            safe(
              r.participants.map((p) => p.name + " (" + p.age + ")").join(", "),
            ) +
            "</small></td><td>" +
            safe((place?.name ?? "") + " – " + (place?.meetingPoint ?? "")) +
            "</td><td>" +
            r.id +
            (r.requested
              ? "<br><b>" + safe(tr("Asked for you")) + "</b>"
              : "") +
            "</td></tr>"
          );
        })
        .join("");
      return (
        "<section><h1>" +
        safe(
          school.instructors.find((i) => i.id === id)?.name ??
            tr("Instructor to be assigned"),
        ) +
        "</h1><p>" +
        safe(school.settings.name) +
        "</p><table><tr>" +
        ["Date", "Time", "Participants", "Meeting point", "Booking"]
          .map((h) => "<th>" + safe(tr(h)) + "</th>")
          .join("") +
        "</tr>" +
        rows +
        "</table></section>"
      );
    })
    .join("");
  const page = window.open("", "_blank", "width=700,height=800");
  if (!page) return;
  page.document.write(
    "<!doctype html><meta charset=utf-8><title>" +
      safe(tr("Instructor ticket")) +
      "</title><style>body{font:13px system-ui,sans-serif;margin:24px;color:#13233a}section{break-inside:avoid;margin-bottom:28px;border-bottom:2px dashed #aab;padding-bottom:18px}h1{font-size:18px;margin:0}table{width:100%;border-collapse:collapse}th,td{text-align:left;vertical-align:top;padding:5px 8px;border-bottom:1px solid #dde}th{font-size:11px;text-transform:uppercase}</style>" +
      body,
  );
  page.document.close();
  page.focus();
  page.print();
}
