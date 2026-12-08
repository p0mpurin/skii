"use client";
import Image from "next/image";
import { useUi } from "@/components/app-language";
import { useRef, useState, type FormEvent } from "react";
import {
  CustomerDetailFields,
  detailsOf,
  FamilyPicker,
  lineTotal,
  printInstructorTicket,
  SaleLines,
} from "./sale-extras";
import {
  CalendarDays,
  Check,
  ChevronRight,
  Clock3,
  ExternalLink,
  Mail,
  MapPin,
  Phone,
  Plus,
  Printer,
  Sparkles,
  TriangleAlert,
  UserRound,
  Wallet,
  X,
} from "lucide-react";
import {
  active,
  allocation,
  bookingContact,
  clock,
  euro,
  formatDay,
  languageNames,
  languages,
  lessonName,
  levels,
  minutes,
  paymentInfo,
  accountCredit,
  season,
  sources,
  nameParts,
  fullName,
  sexes,
  participantId,
  type Name,
  statuses,
  type BookingInput,
  type Customer,
  type Language,
  type Person,
  type Reservation,
  type Snapshot,
  type Source,
  type Status,
  type Voucher,
  spokenLanguages,
  spokenLanguageNames,
  type SpokenLanguage,
  shiftDate,
} from "@/lib/model";
import {
  groupSeats,
  channelRate,
  price,
  recommendations,
  schedulingWarning,
  voucher,
} from "@/lib/rules";
import { errorMessage, type Mutate } from "@/lib/client";
import {
  Avatar,
  Badge,
  Button,
  Dialog,
  ErrorText,
  Field,
  labelOption,
} from "./ui";
export type Draft = {
  date?: string;
  start?: number;
  duration?: number;
  instructorId?: string;
  locationId?: string;
};
export const emptyPerson = (
  language: Language = "en",
  age = 30,
  level: Person["level"] = "Beginner",
): Person => ({ name: "", age, level, language });
export function LanguageSelect({
  value,
  onChange,
  "aria-labelledby": labelledBy,
}: {
  value: Language;
  onChange: (v: Language) => void;
  "aria-labelledby"?: string;
}) {
  const { tr } = useUi();
  return (
    <select
      aria-labelledby={labelledBy}
      value={value}
      onChange={(e) => onChange(e.target.value as Language)}
    >
      {languages.map((l) => (
        <option key={l} value={l}>
          {tr(languageNames[l])}
        </option>
      ))}
    </select>
  );
}
export function NameFields({
  person,
  onChange,
  firstLabel = "First name",
  lastLabel = "Surname",
}: {
  person?: Name;
  onChange?: (person: Name) => void;
  firstLabel?: string;
  lastLabel?: string;
}) {
  const { firstName, lastName } = nameParts(person ?? { name: "" });
  return (
    <>
      <Field label={firstLabel}>
        <input
          name="firstName"
          required
          maxLength={80}
          autoComplete="given-name"
          {...(onChange
            ? {
                value: firstName,
                onChange: (event) =>
                  onChange(fullName(event.target.value, lastName)),
              }
            : { defaultValue: firstName })}
        />
      </Field>
      <Field label={lastLabel}>
        <input
          name="lastName"
          required
          maxLength={79}
          autoComplete="family-name"
          {...(onChange
            ? {
                value: lastName,
                onChange: (event) =>
                  onChange(fullName(firstName, event.target.value)),
              }
            : { defaultValue: lastName })}
        />
      </Field>
    </>
  );
}

export function TaxCodeField({
  value,
  onChange,
  required,
  nonResident,
  onNonResident,
}: {
  value?: string;
  onChange?: (value: string) => void;
  required?: boolean;
  /** With onNonResident, offers "lives outside Italy" in place of a code. */
  nonResident?: boolean;
  onNonResident?: (value: boolean) => void;
}) {
  const { tr } = useUi();
  const field = (
    <Field label={tr("Codice fiscale")}>
      <input
        name="taxCode"
        maxLength={16}
        autoCapitalize="characters"
        spellCheck={false}
        pattern="[A-Za-z0-9]{16}|[0-9]{11}"
        placeholder={
          nonResident ? tr("Not needed") : required ? undefined : tr("Optional")
        }
        required={required && !nonResident}
        disabled={nonResident}
        {...(onChange
          ? {
              value: nonResident ? "" : (value ?? ""),
              onChange: (event) => onChange(event.target.value.toUpperCase()),
            }
          : { defaultValue: value })}
      />
    </Field>
  );
  if (!onNonResident) return field;
  return (
    <div className="tax-code-field">
      {field}
      <label className="check">
        <input
          type="checkbox"
          checked={!!nonResident}
          onChange={(event) => onNonResident(event.target.checked)}
        />
        {tr("Not resident in Italy")}
      </label>
    </div>
  );
}

export function PersonFields({
  person,
  onChange,
  onRemove,
  index,
}: {
  person: Person;
  onChange: (p: Person) => void;
  onRemove?: () => void;
  index: number;
}) {
  const { tr } = useUi();
  return (
    <fieldset className="person-fields">
      <legend>
        {tr("Participant")} {index + 1}
      </legend>
      {onRemove && (
        <Button
          className="person-remove"
          variant="ghost"
          size="icon"
          aria-label={tr("Remove participant")}
          onClick={onRemove}
        >
          <X size={15} />
        </Button>
      )}
      <div className="form-grid">
        <NameFields
          person={person}
          onChange={(name) => onChange({ ...person, ...name })}
        />
        <Field label={tr("Sex")}>
          <select
            value={person.sex ?? "Not specified"}
            onChange={(event) =>
              onChange({ ...person, sex: event.target.value as Person["sex"] })
            }
          >
            {sexes.map(labelOption)}
          </select>
        </Field>
        <Field label={tr("Age")}>
          <input
            required
            type="number"
            min={3}
            max={110}
            value={person.age || ""}
            onChange={(e) =>
              onChange({ ...person, age: Number(e.target.value) })
            }
          />
        </Field>
        <Field label={tr("Year of birth")}>
          <input
            type="number"
            min={1900}
            max={new Date().getFullYear()}
            value={person.birthYear ?? ""}
            onChange={(e) => {
              const birthYear = Number(e.target.value) || undefined;
              onChange({
                ...person,
                birthYear,
                ...(birthYear && birthYear > 1900
                  ? { age: new Date().getFullYear() - birthYear }
                  : {}),
              });
            }}
          />
        </Field>
        <Field label={tr("Skill level")}>
          <select
            value={person.level}
            onChange={(e) =>
              onChange({ ...person, level: e.target.value as Person["level"] })
            }
          >
            {levels.map(labelOption)}
          </select>
        </Field>
        <Field label={tr("Preferred language")}>
          <LanguageSelect
            value={person.language}
            onChange={(language) => onChange({ ...person, language })}
          />
        </Field>
      </div>
    </fieldset>
  );
}
export function BookingForm({
  school,
  draft,
  onClose,
  mutate,
  onSaved,
}: {
  school: Snapshot;
  draft: Draft;
  onClose: () => void;
  mutate: Mutate;
  onSaved: (id: string) => void;
}) {
  const { tr, language } = useUi();
  const instructor = school.instructors.find(
    (i) => i.id === draft.instructorId,
  );
  const fallback =
    school.products.find(
      (p) => !instructor || instructor.disciplines.includes(p.discipline),
    ) ?? school.products[0];
  const [option, setOption] = useState(fallback.id);
  const c = school.courses.find((c) => c.id === option);
  const p = school.products.find((p) => p.id === option) ?? fallback;
  const [date, setDate] = useState(draft.date ?? school.settings.demoDate);
  const [duration, setDuration] = useState(() => {
    const wanted = draft.duration ?? 120;
    return fallback.durations.reduce((best, d) =>
      Math.abs(d - wanted) < Math.abs(best - wanted) ? d : best,
    );
  });
  const [lines, setLines] = useState<BookingInput[]>([]);
  const [details, setDetails] = useState(() => detailsOf());
  const [requested, setRequested] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const [people, setPeople] = useState([emptyPerson()]);
  const [query, setQuery] = useState("");
  const [contact, setContact] = useState<BookingInput["customer"]>({
    name: "",
    email: "",
    phone: "",
    language: "en",
  });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [source, setSource] = useState<Source>("Telephone");
  const [useCredit, setUseCredit] = useState(false);
  const [discountOn, setDiscountOn] = useState(false);
  const [discount, setDiscount] = useState("");
  const [extras, setExtras] = useState<Record<string, number>>({});
  const listPrice = c
    ? channelRate(c, c.price, source, c.sessions[0].date) * people.length
    : price(p, duration, people.length, date, school.settings, source);
  const discountCents = discountOn
    ? Math.max(0, Math.round(Number(discount.replace(",", ".")) * 100) || 0)
    : 0;
  const total = Math.max(0, listPrice - discountCents);
  const services = (school.settings.services ?? []).filter(
    (item) => item.active,
  );
  const extrasTotal = services.reduce(
    (sum, item) => sum + item.price * (extras[item.id] ?? 0),
    0,
  );
  const credit = contact.id ? accountCredit(school, contact.id) : 0;
  const matches = query.trim()
    ? school.customers
        .filter((x) =>
          (x.name + " " + x.email + " " + x.phone + " " + (x.taxCode ?? ""))
            .toLowerCase()
            .includes(query.toLowerCase()),
        )
        .slice(0, 5)
    : [];
  /** The lesson currently described by the form. */
  function currentLine(data: FormData): BookingInput {
    const read = (name: string) => String(data.get(name) ?? "");
    return {
      productId: c ? undefined : p.id,
      courseId: c?.id,
      date: c?.sessions[0].date ?? date,
      start: c?.sessions[0].start ?? minutes(read("start")),
      duration: c?.sessions[0].duration ?? duration,
      locationId: c?.locationId ?? read("location"),
      participants: people,
      customer: {
        ...contact,
        address: {
          street: details.street,
          zip: details.zip,
          city: details.city,
          country: details.country,
        },
        hotel: details.hotel,
        nationality: details.nationality,
        privacy: details.privacy,
        marketing: details.marketing,
      },
      source: read("source") as Source,
      partnerId: read("partner") || undefined,
      smsOptIn: !!data.get("smsOptIn"),
      requested,
      prepaidCode: useCredit ? read("prepaidCode") : undefined,
      discount: discountCents
        ? { cents: discountCents, reason: read("discountReason") }
        : undefined,
      extras: Object.entries(extras)
        .filter(([, quantity]) => quantity > 0)
        .map(([serviceId, quantity]) => ({ serviceId, quantity })),
      deskPaymentMethod: useCredit
        ? undefined
        : (read("deskPayment") as BookingInput["deskPaymentMethod"]),
      instructorId: c ? null : read("instructor") || null,
      requiredLanguage: (read("requiredLanguage") ||
        null) as SpokenLanguage | null,
      notes: read("notes"),
    };
  }
  function addToSale(nextDay: boolean) {
    if (!form.current) return;
    const line = currentLine(new FormData(form.current));
    if (line.participants.some((person) => !person.name.trim())) {
      setError("Name every participant before adding the lesson.");
      return;
    }
    setError("");
    setLines((all) => [...all, line]);
    setDiscountOn(false);
    setDiscount("");
    setExtras({});
    if (nextDay && !c) setDate(shiftDate(date, 1));
  }
  const saleTotal =
    lines.reduce((sum, line) => sum + lineTotal(school, line), 0) +
    total +
    extrasTotal;
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const input = currentLine(new FormData(e.currentTarget));
    try {
      const result = await mutate(
        lines.length
          ? {
              type: "sale",
              // One payment covers every line.
              items: [...lines, input].map((line) => ({
                ...line,
                deskPaymentMethod: input.deskPaymentMethod,
              })),
            }
          : { type: "booking", input },
      );
      if (result.id) onSaved(result.id);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog
      title={tr("New reservation")}
      subtitle={tr("Add a lesson or group booking to the school calendar.")}
      onClose={onClose}
      drawer
    >
      <form className="dialog-form" ref={form} onSubmit={save}>
        <SaleLines
          school={school}
          lines={lines}
          money={(cents) => euro(cents, language)}
          onRemove={(index) => setLines(lines.filter((_, n) => n !== index))}
        />
        <h3>{tr("Lesson details")}</h3>
        <div className="form-grid">
          <Field label={tr("Lesson or course")} wide>
            <select
              value={option}
              onChange={(e) => {
                const id = e.target.value;
                setOption(id);
                const next = school.courses.find((c) => c.id === id);
                if (next)
                  setPeople([
                    emptyPerson(next.language, next.minAge, next.level),
                  ]);
                else {
                  const product = school.products.find((p) => p.id === id);
                  if (product && !product.durations.includes(duration))
                    setDuration(product.durations[0]);
                }
              }}
            >
              <optgroup label={tr("Private lessons")}>
                {school.products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </optgroup>
              <optgroup label={tr("Group courses")}>
                {school.courses
                  .filter((c) => c.published)
                  .map((c) => (
                    <option
                      key={c.id}
                      value={c.id}
                      disabled={groupSeats(school, c) === 0}
                    >
                      {c.name} · {groupSeats(school, c)} {tr("seats")}
                    </option>
                  ))}
              </optgroup>
            </select>
          </Field>
          {c ? (
            <p className="field-wide muted">
              {formatDay(c.sessions[0].date, undefined, language)} ·{" "}
              {clock(c.sessions[0].start)} · {c.sessions.length}{" "}
              {tr("sessions")}
            </p>
          ) : (
            <>
              <Field label={tr("Date")}>
                <input
                  required
                  type="date"
                  min={season(school.settings, school.settings.demoDate).start}
                  max={season(school.settings, school.settings.demoDate).end}
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                />
              </Field>
              <Field label={tr("Start time")}>
                <input
                  name="start"
                  required
                  type="time"
                  step={900}
                  defaultValue={clock(draft.start ?? 540)}
                />
              </Field>
              <Field label={tr("Duration")}>
                <select
                  value={duration}
                  onChange={(e) => setDuration(Number(e.target.value))}
                >
                  {p.durations.map((d) => (
                    <option value={d} key={d}>
                      {d} {tr("min")}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label={tr("Location")}>
                <select
                  name="location"
                  defaultValue={draft.locationId ?? instructor?.locations[0]}
                >
                  {school.settings.locations.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label={tr("Instructor")}>
                <select
                  name="instructor"
                  defaultValue={draft.instructorId ?? ""}
                >
                  <option value="">{tr("Assign later")}</option>
                  {school.instructors
                    .filter(
                      (i) => i.active && i.disciplines.includes(p.discipline),
                    )
                    .map((i) => (
                      <option value={i.id} key={i.id}>
                        {i.name}
                      </option>
                    ))}
                </select>
              </Field>
              <label className="check field-wide">
                <input
                  type="checkbox"
                  checked={requested}
                  onChange={(e) => setRequested(e.target.checked)}
                />{" "}
                {tr("The guest asked for this instructor")}
              </label>
              <Field label={tr("Required language")}>
                <select name="requiredLanguage">
                  <option value="">{tr("Any language")}</option>
                  {spokenLanguages.map((l) => (
                    <option key={l} value={l}>
                      {tr(spokenLanguageNames[l])}
                    </option>
                  ))}
                </select>
              </Field>
            </>
          )}
          <label className="check">
            <input type="checkbox" name="smsOptIn" />
            {tr("Customer agreed to receive booking SMS")}
          </label>
          <Field label={tr("Booking source")} wide>
            <select
              name="source"
              value={source}
              onChange={(e) => setSource(e.target.value as Source)}
            >
              {sources
                .filter((x) => x !== "Online storefront")
                .map(labelOption)}
            </select>
          </Field>
          {source === "Hotel / agency" && !!school.office.partners?.length && (
            <Field label={tr("Sales partner")} wide>
              <select name="partner">
                <option value="">{tr("Choose a sales partner")}</option>
                {school.office.partners
                  .filter((item) => item.active)
                  .map((item) => (
                    <option value={item.id} key={item.id}>
                      {item.name}
                    </option>
                  ))}
              </select>
            </Field>
          )}
        </div>
        <h3>{tr("Paying customer")}</h3>
        <div className="lookup">
          <Field label={tr("Find an existing customer")}>
            <input
              placeholder={tr("Name, email, phone or codice fiscale")}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </Field>
          {matches.length > 0 && (
            <div className="lookup-results">
              {matches.map((x) => (
                <button
                  type="button"
                  key={x.id}
                  onClick={() => {
                    setContact({ ...x, id: x.id });
                    setDetails(detailsOf(x));
                    setQuery("");
                    if (!people[0].name && !c)
                      setPeople([
                        {
                          ...people[0],
                          name: x.name,
                          ...nameParts(x),
                          language: x.language,
                        },
                      ]);
                  }}
                >
                  <strong>{x.name}</strong>
                  <small>
                    {x.email}
                    {x.taxCode ? " · " + x.taxCode : ""}
                  </small>
                </button>
              ))}
            </div>
          )}
        </div>
        {contact.id ? (
          <div className="selected-person">
            <Avatar name={contact.name} />
            <span>
              <strong>{contact.name}</strong>
              <small>{contact.email}</small>
            </span>
            <Button
              variant="ghost"
              size="icon"
              aria-label={tr("Change customer")}
              onClick={() => {
                setContact({ name: "", email: "", phone: "", language: "en" });
                setDetails(detailsOf());
              }}
            >
              <X size={16} />
            </Button>
          </div>
        ) : (
          <div className="form-grid">
            <NameFields
              person={contact}
              onChange={(name) => setContact({ ...contact, ...name })}
            />
            <TaxCodeField
              value={contact.taxCode}
              required={school.settings.requireTaxCode !== false}
              onChange={(taxCode) => setContact({ ...contact, taxCode })}
              nonResident={contact.nonResident}
              onNonResident={(nonResident) =>
                setContact({
                  ...contact,
                  nonResident,
                  taxCode: nonResident ? undefined : contact.taxCode,
                })
              }
            />
            <Field label={tr("Email")}>
              <input
                required
                type="email"
                value={contact.email}
                onChange={(e) =>
                  setContact({ ...contact, email: e.target.value })
                }
              />
            </Field>
            <Field label={tr("Phone")}>
              <input
                value={contact.phone}
                onChange={(e) =>
                  setContact({ ...contact, phone: e.target.value })
                }
              />
            </Field>
            <Field label={tr("Contact language")}>
              <LanguageSelect
                value={contact.language}
                onChange={(language) => setContact({ ...contact, language })}
              />
            </Field>
          </div>
        )}
        <CustomerDetailFields
          school={school}
          value={details}
          consented={
            !!school.customers.find((x) => x.id === contact.id)?.consent
              ?.privacyAt
          }
          onChange={setDetails}
        />
        <div className="inline-heading">
          <h3>{tr("Participants")}</h3>
          <Button
            variant="outline"
            size="small"
            disabled={
              people.length >=
              (c ? Math.min(20, groupSeats(school, c)) : p.maxParticipants)
            }
            onClick={() =>
              setPeople([
                ...people,
                emptyPerson(contact.language, c?.minAge, c?.level),
              ])
            }
          >
            <Plus size={14} /> {tr("Add participant")}
          </Button>
        </div>
        <FamilyPicker
          family={
            school.customers.find((x) => x.id === contact.id)?.family ?? []
          }
          people={people}
          limit={c ? Math.min(20, groupSeats(school, c)) : p.maxParticipants}
          onChange={setPeople}
        />
        {people.map((person, index) => (
          <PersonFields
            key={index}
            person={person}
            index={index}
            onChange={(value) =>
              setPeople(people.map((p, n) => (n === index ? value : p)))
            }
            onRemove={
              people.length > 1
                ? () => setPeople(people.filter((_, n) => n !== index))
                : undefined
            }
          />
        ))}
        <h3>{tr("Price and extras")}</h3>
        <label className="check">
          <input
            type="checkbox"
            checked={discountOn}
            onChange={(event) => setDiscountOn(event.target.checked)}
          />
          {tr("Give a discount")}
        </label>
        {discountOn && (
          <div className="form-grid">
            <Field label={tr("Discount (€)")}>
              <input
                inputMode="decimal"
                required
                value={discount}
                onChange={(event) => setDiscount(event.target.value)}
                placeholder="15"
              />
            </Field>
            <Field label={tr("Reason (shown to the director)")}>
              <input
                name="discountReason"
                required
                minLength={3}
                maxLength={120}
                placeholder={tr("e.g. returning family")}
              />
            </Field>
          </div>
        )}
        {services.length > 0 && (
          <div className="booking-extras">
            <p className="muted">
              {tr("Add-on services, collected for our partners")}
            </p>
            {services.map((item) => (
              <label key={item.id} className="booking-extra">
                <span>
                  <strong>{item.name}</strong>
                  <small>
                    {item.provider} · {euro(item.price, language)}
                  </small>
                </span>
                <input
                  type="number"
                  min={0}
                  max={20}
                  aria-label={tr("Quantity of {name}", { name: item.name })}
                  value={extras[item.id] ?? 0}
                  onChange={(event) =>
                    setExtras({
                      ...extras,
                      [item.id]: Math.max(0, Number(event.target.value) || 0),
                    })
                  }
                />
              </label>
            ))}
          </div>
        )}
        <label className="check">
          <input
            type="checkbox"
            checked={useCredit}
            onChange={(event) => setUseCredit(event.target.checked)}
          />
          {tr("Use a prepaid voucher or lesson pass")}
        </label>
        {useCredit ? (
          <Field label={tr("Prepaid code")}>
            <input
              name="prepaidCode"
              maxLength={20}
              pattern="[A-Fa-f0-9]{20}"
              autoCapitalize="characters"
              required
            />
          </Field>
        ) : (
          <Field label={tr("Full payment collected")} wide>
            <select name="deskPayment" required defaultValue="">
              <option value="">{tr("Choose how the customer paid")}</option>
              {["Card", "Cash", "Bank transfer"].map(labelOption)}
              {credit >= total && !extrasTotal && (
                <option value="Account credit">
                  {tr("Account credit ({amount} available)", {
                    amount: euro(credit, language),
                  })}
                </option>
              )}
            </select>
          </Field>
        )}
        <Field label={tr("Internal notes")}>
          <textarea name="notes" rows={2} />
        </Field>
        {!useCredit && (
          <div className="sale-add">
            <Button
              variant="outline"
              size="small"
              disabled={lines.length >= 19}
              onClick={() => addToSale(false)}
            >
              <Plus size={14} /> {tr("Add another lesson to this sale")}
            </Button>
            {!c && (
              <Button
                variant="outline"
                size="small"
                disabled={lines.length >= 19}
                onClick={() => addToSale(true)}
              >
                {tr("Add and repeat next day")}
              </Button>
            )}
          </div>
        )}
        <ErrorText error={error} />
        <footer className="dialog-actions">
          <div>
            <small>
              {lines.length
                ? tr("Sale of {count} lessons", { count: lines.length + 1 })
                : extrasTotal
                  ? tr("Lesson {lesson} + extras {extras}", {
                      lesson: euro(total, language),
                      extras: euro(extrasTotal, language),
                    })
                  : discountCents
                    ? tr("List price {price}, discount {discount}", {
                        price: euro(listPrice, language),
                        discount: euro(discountCents, language),
                      })
                    : tr("Booking total")}
            </small>
            <strong>
              {euro(Number.isFinite(saleTotal) ? saleTotal : 0, language)}
            </strong>
          </div>
          <Button type="submit" disabled={busy}>
            {busy ? tr("Saving…") : tr("Create reservation")}{" "}
            <ChevronRight size={16} />
          </Button>
        </footer>
      </form>
    </Dialog>
  );
}
export function VoucherView({
  value,
  name,
  onBack,
}: {
  value: Voucher;
  name: string;
  onBack?: () => void;
}) {
  const { tr, language } = useUi();
  return (
    <article className="voucher sheet-print">
      <div className="voucher-top">
        <span className="tile-icon green">
          <Check size={22} />
        </span>
        <div>
          <h2>
            {value.reservation.status === "Pending"
              ? tr("Reservation received")
              : tr("Booking voucher")}
          </h2>
          <p>
            {name} · {value.id}
          </p>
        </div>
      </div>
      <div className="voucher-info">
        <span>
          <MapPin size={18} />
          <div>
            <strong>{value.location}</strong>
            <small>{value.meetingPoint}</small>
          </div>
        </span>
        <span>
          <CalendarDays size={18} />
          <div>
            <strong>
              {value.sessions
                .map(
                  (s) =>
                    formatDay(s.date, undefined, language) +
                    " · " +
                    clock(s.start) +
                    "–" +
                    clock(s.start + s.duration),
                )
                .join(" / ")}
            </strong>
            <small>{tr("Europe/Rome")}</small>
          </div>
        </span>
        <span>
          <Wallet size={18} />
          <div>
            <strong>
              {euro(value.grossPaid ?? value.paid, language)} {tr("paid")}
            </strong>
            <small>{tr(value.paymentStatus)}</small>
          </div>
        </span>
        <span>
          <UserRound size={18} />
          <div>
            <strong>{value.customer}</strong>
            <small>
              {value.reservation.participants
                .map(
                  (p) =>
                    p.name +
                    " (" +
                    p.age +
                    ", " +
                    tr(p.level) +
                    ", " +
                    tr(languageNames[p.language]) +
                    ")",
                )
                .join(" · ")}
            </small>
          </div>
        </span>
      </div>
      {/^(?:SO|PS)-[0-9]{1,10}$/.test(value.id) && (
        <div className="ticket-barcode">
          <Image
            unoptimized
            loading="eager"
            src={"/api/ticket?code=" + encodeURIComponent(value.id)}
            width={190}
            height={60}
            alt={tr("Check-in barcode for {code}", { code: value.id })}
          />
          <small>{value.id}</small>
        </div>
      )}
      <div className="voucher-actions no-print">
        <Button onClick={() => window.print()}>
          <Printer size={16} /> {tr("Print / save PDF")}
        </Button>
        <Button asChild variant="outline">
          <a
            href={"/voucher/" + encodeURIComponent(value.token)}
            target="_blank"
            rel="noreferrer"
          >
            <ExternalLink size={15} /> {tr("Open voucher")}
          </a>
        </Button>
        {value.receiptAvailable && (
          <Button asChild variant="outline">
            <a
              href={"/receipt/" + encodeURIComponent(value.token)}
              target="_blank"
              rel="noreferrer"
            >
              <ExternalLink size={15} /> {tr("Payment receipt")}
            </a>
          </Button>
        )}
        {onBack && (
          <Button variant="ghost" onClick={onBack}>
            {tr("Back to lessons")}
          </Button>
        )}
      </div>
    </article>
  );
}
function BookingContactCard({
  contact,
  customer,
  onCustomer,
}: {
  contact: ReturnType<typeof bookingContact>;
  customer: Customer | undefined;
  onCustomer: (trigger: HTMLButtonElement) => void;
}) {
  const { tr } = useUi();
  const phone = contact?.phone?.trim() ?? "";
  const number = phone.replace(/[\s().-]/g, "");
  const email = contact?.email?.trim() ?? "";
  const differs =
    contact &&
    customer &&
    (contact.name !== customer.name ||
      contact.phone !== customer.phone ||
      contact.email !== customer.email ||
      contact.language !== customer.language);
  const missing = tr("Not on file");

  return (
    <section className="booking-contact" aria-label={tr("Booking contact")}>
      <header className="booking-contact-header">
        <h3>
          <UserRound size={16} aria-hidden />
          {tr("Booking contact")}
        </h3>
        {customer && (
          <Button
            variant="outline"
            size="small"
            aria-haspopup="dialog"
            onClick={(event) => onCustomer(event.currentTarget)}
          >
            {tr("Open customer profile")} <ChevronRight size={14} aria-hidden />
          </Button>
        )}
      </header>
      <dl className="booking-contact-grid">
        <div>
          <dt>{tr("Phone")}</dt>
          <dd>
            {number && /^\+?\d+$/.test(number) ? (
              <a
                href={"tel:" + number}
                aria-label={tr("Call {number}", { number: phone })}
              >
                <Phone size={15} aria-hidden />
                <span>{phone}</span>
              </a>
            ) : (
              phone || missing
            )}
          </dd>
        </div>
        <div>
          <dt>{tr("Email")}</dt>
          <dd>
            {email && /^[^@\s]+@[^@\s]+$/.test(email) ? (
              <a
                href={
                  "mailto:" + encodeURIComponent(email).replaceAll("%40", "@")
                }
                aria-label={tr("Email {address}", { address: email })}
              >
                <Mail size={15} aria-hidden />
                <span>{email}</span>
              </a>
            ) : (
              email || missing
            )}
          </dd>
        </div>
        <div>
          <dt>{tr("Preferred language")}</dt>
          <dd>{contact ? tr(languageNames[contact.language]) : missing}</dd>
        </div>
        <div>
          <dt>{tr("Codice fiscale")}</dt>
          <dd>
            {customer?.taxCode ? <code>{customer.taxCode}</code> : missing}
          </dd>
        </div>
      </dl>
      {differs && (
        <p className="booking-contact-note">
          {tr(
            "The contact details on this booking differ from the current customer profile.",
          )}
        </p>
      )}
    </section>
  );
}

export function ReservationDrawer({
  school,
  r,
  mutate,
  onClose,
  onCourse,
  onCustomer,
}: {
  school: Snapshot;
  r: Reservation;
  mutate: Mutate;
  onClose: () => void;
  onCourse: (id: string) => void;
  onCustomer: (trigger: HTMLButtonElement) => void;
}) {
  const { tr, language } = useUi();
  const [tab, setTab] = useState(
    !allocation(school, r) && active(r) ? "Assignment" : "Details",
  );
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [date, setDate] = useState(r.date);
  const [start, setStart] = useState(r.start);
  const [duration, setDuration] = useState(r.duration);
  const [instructor, setInstructor] = useState(allocation(school, r) ?? "");
  const [people, setPeople] = useState(r.participants);
  const c = bookingContact(school, r);
  const billingCustomer = school.customers.find(
    (customer) => customer.id === r.customerId,
  );
  const course = school.courses.find((c) => c.id === r.courseId);
  const packageDays = r.packageDays ?? 1;
  const soldBy = school.payments.find(
    (x) => x.reservationId === r.id,
  )?.operator;
  const issue = schedulingWarning(school, r);
  const pay = paymentInfo(school, r);
  const stripePayment = pay.entries.some((p) => p.method === "Stripe Connect");
  const canRecordPayment =
    !stripePayment &&
    !r.prepaid &&
    active(r) &&
    (pay.status === "Unpaid" || pay.status === "Deposit paid");
  const canRefund = !stripePayment && !r.prepaid && pay.paid > 0;
  const matching = recommendations(school, {
    ...r,
    date: date || r.date,
    start: Number.isFinite(start) ? start : r.start,
    duration: duration || r.duration,
  });
  async function run(action: Parameters<Mutate>[0]) {
    setBusy(true);
    setError("");
    try {
      await mutate(action);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  function choose(id: string) {
    setInstructor(id);
    if (course)
      void run({ type: "course", course: { ...course, instructorId: id } });
    else
      void run({
        type: "schedule",
        id: r.id,
        date,
        start,
        duration,
        instructorId: id || null,
      });
  }
  return (
    <Dialog
      title={r.id + " · " + (c?.name ?? tr("Guest"))}
      subtitle={tr(lessonName(school, r)) + " · " + tr(r.source)}
      onClose={onClose}
      drawer
    >
      <div className="drawer-summary">
        <Badge value={r.status} />
        <Badge value={pay.status} />
        <span>
          <CalendarDays size={14} />
          {formatDay(r.date, undefined, language)} · {clock(r.start)}–
          {clock(r.start + r.duration)}
        </span>
        {packageDays > 1 && (
          <span>{tr("{count} consecutive days", { count: packageDays })}</span>
        )}
        <strong>{euro(r.total, language)}</strong>
      </div>
      <BookingContactCard
        contact={c}
        customer={billingCustomer}
        onCustomer={onCustomer}
      />
      <nav className="tabs" aria-label={tr("Reservation details")}>
        {["Details", "Assignment", "Payments", "Voucher", "Activity"].map(
          (t) => (
            <button
              key={t}
              className={t === tab ? "selected" : ""}
              onClick={() => {
                setTab(t);
                setError("");
              }}
            >
              {tr(t)}
            </button>
          ),
        )}
      </nav>
      <div className="dialog-form">
        <ErrorText error={error} />
        {tab === "Details" && (
          <>
            <div className="sale-facts">
              {soldBy && (
                <span>
                  {tr("Sold by {name}", {
                    name: soldBy === "Online" ? tr("Online") : soldBy,
                  })}
                </span>
              )}
              {r.requested && (
                <span>{tr("Guest asked for this instructor")}</span>
              )}
              {r.saleId && (
                <span>{tr("Part of a sale of several lessons")}</span>
              )}
              <Button
                variant="outline"
                size="small"
                onClick={() =>
                  printInstructorTicket(school, r.id, tr, language)
                }
              >
                {tr("Instructor ticket")}
              </Button>
            </div>
            {(r.checkIns?.length ?? 0) > 0 && (
              <p className="notice">{tr("Checked in")}</p>
            )}
            {issue && (
              <div className="notice warning">
                <TriangleAlert size={16} />
                <span>{tr(issue)}</span>
                <Button
                  size="small"
                  variant="outline"
                  onClick={() => setTab("Assignment")}
                >
                  {tr("Review assignment")}
                </Button>
              </div>
            )}
            <div className="form-grid">
              <Field label={tr("Reservation status")}>
                <select
                  value={r.status}
                  disabled={busy}
                  onChange={(e) =>
                    void run({
                      type: "status",
                      id: r.id,
                      status: e.target.value as Status,
                    })
                  }
                >
                  {statuses.map(labelOption)}
                </select>
              </Field>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void run({ type: "participants", id: r.id, people });
              }}
            >
              <h3>{tr("Participants")}</h3>
              {people.map((person, index) => (
                <div key={index}>
                  <PersonFields
                    person={person}
                    index={index}
                    onChange={(p) =>
                      setPeople(people.map((x, i) => (i === index ? p : x)))
                    }
                  />
                  {r.absences?.some(
                    (entry) => entry.participantId === participantId(r, index),
                  ) && (
                    <p className="notice warning">
                      {person.name} {tr("· Absent in")}{" "}
                      {
                        r.absences.filter(
                          (entry) =>
                            entry.participantId === participantId(r, index),
                        ).length
                      }{" "}
                      {tr("session(s)")}
                    </p>
                  )}
                </div>
              ))}
              <Button
                variant="outline"
                size="small"
                type="submit"
                disabled={busy}
              >
                {tr("Save participants")}
              </Button>
            </form>
            {course && (
              <form
                className="stack"
                onSubmit={(e) => {
                  e.preventDefault();
                  const data = new FormData(e.currentTarget);
                  const index = data.get("person");
                  void run({
                    type: "move",
                    id: r.id,
                    courseId: String(data.get("destination")),
                    participantIndex: index === "" ? undefined : Number(index),
                  }).then(() => setPeople(r.participants));
                }}
              >
                <h3>{tr("Move group enrollment")}</h3>
                <div className="form-grid">
                  <Field label={tr("Destination course")}>
                    <select name="destination" required>
                      <option value="">{tr("Choose course")}</option>
                      {school.courses
                        .filter(
                          (c) =>
                            c.id !== course.id &&
                            c.published &&
                            c.level === course.level &&
                            c.discipline === course.discipline &&
                            channelRate(
                              c,
                              c.price,
                              r.salesPartner ? "Hotel / agency" : r.source,
                              c.sessions[0].date,
                            ) === Math.trunc(r.total / r.participants.length),
                        )
                        .map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name} ({groupSeats(school, c)} {tr("seats)")}
                          </option>
                        ))}
                    </select>
                  </Field>
                  <Field label={tr("Who to move")}>
                    <select name="person">
                      <option value="">{tr("Entire reservation")}</option>
                      {r.participants.map((p, i) => (
                        <option key={i} value={i}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </Field>
                </div>
                <Button
                  variant="outline"
                  size="small"
                  type="submit"
                  disabled={busy}
                >
                  {tr("Move participants")}
                </Button>
              </form>
            )}
            <form
              className="stack"
              onSubmit={(e) => {
                e.preventDefault();
                void run({
                  type: "notes",
                  id: r.id,
                  notes: String(new FormData(e.currentTarget).get("notes")),
                });
              }}
            >
              {active(r) && (
                <div className="notice booking-request">
                  <div>
                    <strong>{tr("Missing booking details?")}</strong>
                    <small>
                      {tr("Send a secure link to the paying customer.")}
                    </small>
                  </div>
                  <Button
                    variant="outline"
                    size="small"
                    disabled={busy}
                    onClick={() =>
                      void run({
                        type: "request-info",
                        id: r.id,
                        fields: c?.phone
                          ? ["participants"]
                          : ["phone", "participants"],
                      })
                    }
                  >
                    {tr("Request information")}
                  </Button>
                </div>
              )}
              <Field label={tr("Internal notes")}>
                <textarea name="notes" rows={3} defaultValue={r.notes} />
              </Field>
              <Button
                variant="outline"
                size="small"
                type="submit"
                disabled={busy}
              >
                {tr("Save notes")}
              </Button>
            </form>
          </>
        )}
        {tab === "Assignment" && (
          <>
            {issue && (
              <div className="notice warning">
                <TriangleAlert size={16} />
                {tr(issue)}
              </div>
            )}
            {course ? (
              <Button variant="outline" onClick={() => onCourse(course.id)}>
                {tr("Open course sessions")} <ChevronRight size={15} />
              </Button>
            ) : (
              <form
                className="stack"
                onSubmit={(e) => {
                  e.preventDefault();
                  choose(instructor);
                }}
              >
                <div className="form-grid">
                  <Field label={tr("Date")}>
                    <input
                      type="date"
                      required
                      min={
                        season(school.settings, school.settings.demoDate).start
                      }
                      max={
                        season(school.settings, school.settings.demoDate).end
                      }
                      value={date}
                      onChange={(e) => setDate(e.target.value)}
                    />
                  </Field>
                  <Field label={tr("Start")}>
                    <input
                      type="time"
                      step={900}
                      required
                      value={clock(start)}
                      onChange={(e) => setStart(minutes(e.target.value))}
                    />
                  </Field>
                  <Field label={tr("Duration (minutes)")}>
                    <input
                      required
                      type="number"
                      step={15}
                      min={30}
                      max={480}
                      value={duration || ""}
                      onChange={(e) => setDuration(Number(e.target.value))}
                    />
                  </Field>
                  <Field label={tr("Instructor")}>
                    <select
                      value={instructor}
                      onChange={(e) => setInstructor(e.target.value)}
                    >
                      <option value="">{tr("Unassigned")}</option>
                      {school.instructors
                        .filter((i) => i.active || i.id === instructor)
                        .map((i) => (
                          <option key={i.id} value={i.id}>
                            {i.name}
                            {matching.some((m) => m.instructor.id === i.id)
                              ? ""
                              : tr(" · conflict")}
                          </option>
                        ))}
                    </select>
                  </Field>
                </div>
                <Button
                  type="submit"
                  variant="outline"
                  disabled={busy || !active(r) || r.status === "Completed"}
                >
                  {tr("Save schedule")}
                </Button>
              </form>
            )}
            <h3 className="sparkle-title">
              <Sparkles size={17} /> {tr("Smart assignment")}
            </h3>
            <p className="muted">
              {tr(
                "Top matches based on availability, qualifications and customer preferences.",
              )}
            </p>
            {matching.length === 0 ? (
              <p className="notice warning">
                {tr("No eligible instructor for this schedule.")}
              </p>
            ) : (
              matching
                .slice(0, 3)
                .map(({ instructor, score, reasons, load }, n) => (
                  <div className="suggestion" key={instructor.id}>
                    <Avatar name={instructor.name} color={instructor.color} />
                    <div>
                      <strong>
                        {instructor.name}
                        {n === 0 && (
                          <span className="rank">{tr("Top match")}</span>
                        )}
                      </strong>
                      <small>
                        {reasons.map((reason) => tr(reason)).join(" · ") ||
                          tr("Meets all requirements")}
                      </small>
                      <small>
                        <Clock3 size={12} /> {load / 60}
                        {tr("h assigned · Score")} {score}
                      </small>
                    </div>
                    <Button
                      size="small"
                      variant={n === 0 ? "default" : "outline"}
                      disabled={busy || !active(r) || r.status === "Completed"}
                      onClick={() => choose(instructor.id)}
                    >
                      {tr("Assign")}
                    </Button>
                  </div>
                ))
            )}
          </>
        )}
        {tab === "Payments" && (
          <>
            <div className="payment-totals">
              <div>
                <small>{tr("Total")}</small>
                <strong>{euro(r.total, language)}</strong>
              </div>
              <div>
                <small>{tr("Paid")}</small>
                <strong>{euro(pay.paid, language)}</strong>
              </div>
              {canRecordPayment && (
                <div>
                  <small>{tr("Unrecorded payment")}</small>
                  <strong>{euro(pay.due, language)}</strong>
                </div>
              )}
            </div>
            {r.discount && (
              <p className="notice">
                {tr("Discount {amount} from {price}", {
                  amount: euro(r.discount.cents, language),
                  price: euro(r.discount.listPrice, language),
                })}{" "}
                · {r.discount.reason}
              </p>
            )}
            {!!r.extras?.length && (
              <div className="booking-extras-summary">
                <small>
                  {tr("Add-on services, collected for our partners")}
                </small>
                {r.extras.map((line) => (
                  <div key={line.serviceId}>
                    <span>
                      {line.quantity > 1 ? line.quantity + " × " : ""}
                      {line.name}
                      <small>{line.provider}</small>
                    </span>
                    <strong>
                      {euro(line.cents * line.quantity, language)}
                    </strong>
                  </div>
                ))}
              </div>
            )}
            {stripePayment && (
              <p className="notice">
                {tr("Manage Stripe payments and refunds in Stripe.")}
              </p>
            )}
            {(canRecordPayment || canRefund) && (
              <form
                className="stack"
                onSubmit={(e) => {
                  e.preventDefault();
                  const data = new FormData(e.currentTarget);
                  void run({
                    type: "payment",
                    id: r.id,
                    cents: Math.round(Number(data.get("amount")) * 100),
                    kind: data.get(
                      "kind",
                    ) as Snapshot["payments"][number]["kind"],
                    method: data.get(
                      "method",
                    ) as Snapshot["payments"][number]["method"],
                  });
                }}
              >
                <div className="form-grid">
                  <Field label={tr("Transaction")}>
                    <select name="kind">
                      {canRecordPayment && labelOption("Payment")}
                      {canRefund && labelOption("Refund")}
                    </select>
                  </Field>
                  <Field label={tr("Amount (€)")}>
                    <input
                      name="amount"
                      key={pay.due}
                      type="number"
                      min=".01"
                      step=".01"
                      required
                      defaultValue={canRecordPayment ? pay.due / 100 : ""}
                    />
                  </Field>
                  <Field label={tr("Payment method")} wide>
                    <select name="method">
                      {["Card", "Cash", "Bank transfer", "Simulated card"].map(
                        labelOption,
                      )}
                    </select>
                  </Field>
                </div>
                <Button type="submit" disabled={busy}>
                  {tr("Record transaction")}
                </Button>
              </form>
            )}
            <h3>{tr("Transaction history")}</h3>
            {pay.entries.length ? (
              pay.entries.map((p) => (
                <div className="mini-row" key={p.id}>
                  <span>
                    {tr(p.kind)} · {tr(p.method)}
                  </span>
                  <strong>{euro(p.cents, language)}</strong>
                </div>
              ))
            ) : (
              <p className="muted">{tr("No transactions yet.")}</p>
            )}
          </>
        )}
        {tab === "Voucher" && (
          <VoucherView value={voucher(school, r)} name={school.settings.name} />
        )}
        {tab === "Activity" && (
          <>
            {school.activity
              .filter((a) => a.reservationId === r.id)
              .map((a) => (
                <div className="mini-row" key={a.id}>
                  <span>
                    <strong>{tr(a.title)}</strong>
                    <small>{a.detail}</small>
                  </span>
                  <time>
                    {formatDay(a.at.slice(0, 10), undefined, language)}
                  </time>
                </div>
              ))}
            {!school.activity.some((a) => a.reservationId === r.id) && (
              <p className="muted">
                {tr("Reservation created")}{" "}
                {formatDay(r.createdAt.slice(0, 10), undefined, language)}.
              </p>
            )}
          </>
        )}
      </div>
    </Dialog>
  );
}
