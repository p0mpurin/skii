"use client";
import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { useLocale, useTranslations } from "next-intl";
import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock3,
  LockKeyhole,
  MapPin,
  Minus,
  MountainSnow,
  Plus,
  ShieldCheck,
  ShoppingBag,
  Snowflake,
  Sparkles,
  UserRound,
  Users,
  X,
} from "lucide-react";
import {
  clock,
  euro,
  formatDay,
  languageNames,
  languages,
  levels,
  season,
  sexes,
  shiftDate,
  type BookingInput,
  type Language,
  type Person,
  type PublicSchool,
  type SpokenLanguage,
  type Voucher,
} from "@/lib/model";
import { channelRate, price } from "@/lib/rules";
import { DEFAULT_ONLINE_FEE } from "@/lib/office-model";
import {
  checkout,
  checkoutCart,
  errorMessage,
  schoolRequest,
} from "@/lib/client";
import { useUi } from "./app-language";
import { Avatar, Button, ErrorText, Field, cn } from "./ui";
import { emptyPerson, NameFields, TaxCodeField } from "./booking";
import { LanguageFlag } from "./instructor-marks";

type Quote = { start: number; price: number; preferredAvailable: boolean };
type DayInfo = { date: string; count: number; from: number | null };
type StepKey = "lesson" | "when" | "skiers" | "pay";
/** A lesson put aside to pay together with others. */
export type CartItem = {
  key: string;
  title: string;
  price: number;
  input: Omit<BookingInput, "source" | "customer">;
};

const levelTone: Record<Person["level"], string> = {
  Beginner: "green",
  Intermediate: "blue",
  Advanced: "red",
};
const levelHint: Record<Person["level"], string> = {
  Beginner: "First days on snow or still on the nursery slope",
  Intermediate: "Linked turns on blue runs",
  Advanced: "At ease on red and black runs",
};

/** Month grid, Monday first, as YYYY-MM-DD strings (blank days are ""). */
function monthDays(month: string) {
  const [y, m] = month.split("-").map(Number);
  const first = new Date(Date.UTC(y, m - 1, 1));
  const length = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const offset = (first.getUTCDay() + 6) % 7;
  return [
    ...Array.from({ length: offset }, () => ""),
    ...Array.from({ length }, (_, n) => shiftDate(month + "-01", n)),
  ];
}
const monthOf = (date: string) => date.slice(0, 7);
function shiftMonth(month: string, by: number) {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + by, 1));
  return d.toISOString().slice(0, 7);
}
const hours = (minutes: number) =>
  minutes % 60
    ? Math.floor(minutes / 60) + " h " + String(minutes % 60).padStart(2, "0")
    : minutes / 60 + " h";

/**
 * The guest's booking, one clear decision per step, with the order and the
 * price kept in view the whole way.
 */
export function BookingFlow({
  id,
  school,
  partner,
  close,
  onPaid,
  cart,
  onCart,
  defaults,
}: {
  /** A lesson or course to book; empty to check out the cart alone. */
  id: string;
  school: PublicSchool;
  partner: string;
  close: () => void;
  onPaid: (vouchers: Voucher[]) => void;
  cart: CartItem[];
  onCart: (items: CartItem[]) => void;
  defaults: { age?: number; level?: Person["level"]; language?: Language };
}) {
  const { tr } = useUi();
  const t = useTranslations();
  const l = useLocale() as Language;
  const p = school.products.find((x) => x.id === id);
  const course = school.courses.find((c) => c.id === id);
  const cartOnly = !p && !course;
  const title = cartOnly ? tr("Your cart") : tr(p?.name ?? course?.name ?? "");
  const steps: StepKey[] = cartOnly
    ? ["pay"]
    : course
      ? ["lesson", "skiers", "pay"]
      : ["lesson", "when", "skiers", "pay"];
  // Card checkout pays one lesson per session, so the cart is demo-only.
  const canCart = school.checkoutMode !== "stripe";
  const [stepIndex, setStepIndex] = useState(0);
  const step = steps[stepIndex];

  const today = school.settings.demoDate;
  const range = season(school.settings, today);
  const firstDay = range.start > today ? range.start : today;
  const minAge = course?.minAge ?? p?.minAge ?? 3;
  const maxAge = course?.maxAge ?? p?.maxAge ?? 110;
  const initialAge =
    defaults.age ?? course?.minAge ?? Math.min(maxAge, Math.max(minAge, 30));

  const [date, setDate] = useState(course?.sessions[0].date ?? "");
  const [month, setMonth] = useState(monthOf(firstDay));
  const [duration, setDuration] = useState(
    course?.sessions[0].duration ??
      (p?.durations.includes(120) ? 120 : (p?.durations[0] ?? 120)),
  );
  const [locationId, setLocation] = useState(
    course?.locationId ?? school.settings.locations[0].id,
  );
  const [qty, setQty] = useState(1);
  const [teachIn, setTeachIn] = useState<SpokenLanguage | "">(
    defaults.language ?? "",
  );
  const [preferred, setPreferred] = useState("");
  const [showAllInstructors, setShowAll] = useState(false);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [quotes, setQuotes] = useState<Quote[] | null>(null);
  const [days, setDays] = useState<Record<string, DayInfo>>({});
  const [daysLoading, setDaysLoading] = useState(false);
  const [error, setError] = useState("");
  const [infoError, setInfoError] = useState("");
  const personLanguage = (): Language =>
    (languages as readonly string[]).includes(teachIn)
      ? (teachIn as Language)
      : (defaults.language ?? l);
  const [people, setPeople] = useState<Person[]>([
    emptyPerson(personLanguage(), initialAge, course?.level ?? defaults.level),
  ]);
  const [smsOptIn, setSmsOptIn] = useState(false);
  const [contact, setContact] = useState<BookingInput["customer"]>({
    name: "",
    email: "",
    phone: "",
    language: l,
  });
  const [fail, setFail] = useState(false);
  const [busy, setBusy] = useState(false);
  const [summaryOpen, setSummaryOpen] = useState(false);
  const retryKey = useRef("");
  const sheet = useRef<HTMLDialogElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const times = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const dialog = sheet.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  useEffect(() => {
    body.current?.scrollTo({ top: 0 });
  }, [stepIndex]);

  const instructors = school.instructors.filter(
    (i) =>
      p &&
      i.disciplines.includes(p.discipline) &&
      i.locations.includes(locationId) &&
      (!teachIn || i.languages.includes(teachIn)),
  );
  const spoken = [
    ...new Set(
      school.instructors
        .filter((i) => p && i.disciplines.includes(p.discipline))
        .flatMap((i) => i.languages),
    ),
  ];
  const place = school.settings.locations.find((x) => x.id === locationId);
  const instructor = school.instructors.find((i) => i.id === preferred);

  const estimate = p
    ? price(
        p,
        duration,
        qty,
        date || firstDay,
        school.settings,
        "Online storefront",
      )
    : 0;
  const total = course
    ? channelRate(
        course,
        course.price,
        "Online storefront",
        course.sessions[0].date,
      ) * qty
    : (quote?.price ?? estimate);
  const fee = school.settings.onlineFeeCents ?? DEFAULT_ONLINE_FEE;
  const cartTotal = cart.reduce((sum, item) => sum + item.price, 0);
  const lessons = cart.length + (cartOnly ? 0 : 1);
  const dueNow = (cartOnly ? 0 : total) + cartTotal + fee * lessons;
  const start = course?.sessions[0].start ?? quote?.start;

  // Which days of the visible month still have room.
  useEffect(() => {
    if (!p || step !== "when") return;
    const controller = new AbortController();
    const query = new URLSearchParams({
      view: "days",
      productId: p.id,
      from: month + "-01",
      days: String(monthDays(month).filter(Boolean).length),
      duration: String(duration),
      locationId,
      quantity: String(qty),
      preferredInstructorId: preferred,
      partner,
    });
    const timer = setTimeout(() => setDaysLoading(true), 0);
    schoolRequest<DayInfo[]>("?" + query, { signal: controller.signal })
      .then((value) => {
        if (controller.signal.aborted) return;
        setDays((prev) => {
          const next = { ...prev };
          for (const d of value) next[d.date] = d;
          return next;
        });
        // Start on the first day with room, so the times show at once.
        const open = value.find((d) => d.count > 0);
        if (open) setDate((current) => current || open.date);
      })
      .catch(() => undefined)
      .finally(() => {
        if (!controller.signal.aborted) setDaysLoading(false);
      });
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [p, step, month, duration, locationId, qty, preferred, partner]);

  // Start times for the chosen day, kept fresh while the guest decides.
  useEffect(() => {
    if (!p || !date || step !== "when") return;
    const controller = new AbortController();
    const query = new URLSearchParams({
      view: "slots",
      productId: p.id,
      date,
      duration: String(duration),
      locationId,
      quantity: String(qty),
      preferredInstructorId: preferred,
      partner,
    });
    async function update() {
      if (document.hidden) return;
      try {
        const value = await schoolRequest<Quote[]>("?" + query, {
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;
        setQuotes(value);
        setInfoError("");
        setQuote((prev) =>
          prev ? (value.find((q) => q.start === prev.start) ?? null) : null,
        );
      } catch (e) {
        if (!controller.signal.aborted) {
          setInfoError(errorMessage(e));
          setQuotes([]);
        }
      }
    }
    void update();
    const timer = setInterval(update, 8000);
    const channel = new BroadcastChannel("skioffice-school");
    channel.addEventListener("message", update);
    window.addEventListener("focus", update);
    return () => {
      controller.abort();
      clearInterval(timer);
      channel.close();
      window.removeEventListener("focus", update);
    };
  }, [p, date, duration, locationId, qty, preferred, step, partner]);

  /** Anything that changes price or availability clears the chosen time. */
  function edit() {
    setQuotes(null);
    setQuote(null);
    setError("");
    setInfoError("");
    setDays({});
    retryKey.current = "";
  }
  function setPerson(n: number, patch: Partial<Person>) {
    setPeople(people.map((x, i) => (i === n ? { ...x, ...patch } : x)));
  }
  const maxQty = Math.min(20, course?.seats ?? p?.maxParticipants ?? 1);

  async function next(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    if (step === "when" && !quote) {
      setError(t("selectTime"));
      return;
    }
    if (step === "lesson" || step === "when") {
      const nextStep = steps[stepIndex + 1];
      if (nextStep === "skiers")
        setPeople(
          Array.from(
            { length: qty },
            (_, i) =>
              people[i] ??
              emptyPerson(
                personLanguage(),
                initialAge,
                course?.level ?? defaults.level,
              ),
          ),
        );
      setStepIndex(stepIndex + 1);
      return;
    }
    if (step === "skiers") {
      setStepIndex(stepIndex + 1);
      return;
    }
    setBusy(true);
    if (!retryKey.current) retryKey.current = crypto.randomUUID();
    try {
      if (cart.length) {
        const paying = { customer: contact, smsOptIn, simulateFailure: fail };
        const { vouchers } = await checkoutCart(
          [
            ...cart.map((item) => ({ ...item.input, ...paying })),
            ...(cartOnly ? [] : [{ ...current(), ...paying }]),
          ],
          retryKey.current,
        );
        announce();
        onCart([]);
        onPaid(vouchers);
        return;
      }
      const result = await checkout(
        {
          productId: p?.id,
          courseId: course?.id,
          date,
          start: start!,
          duration,
          locationId,
          participants: people,
          customer: contact,
          smsOptIn,
          partnerId: partner || undefined,
          preferredInstructorId: preferred || null,
          checkout: "Full",
          simulateFailure: fail,
        },
        retryKey.current,
      );
      if (result.redirectUrl) {
        window.location.assign(result.redirectUrl);
        return;
      }
      if (!result.voucher)
        throw new Error("Booking confirmation is unavailable.");
      announce();
      onPaid([result.voucher]);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  /** This lesson as the server books it, without the payer. */
  function current(): CartItem["input"] {
    return {
      productId: p?.id,
      courseId: course?.id,
      date,
      start: start!,
      duration,
      locationId,
      participants: people,
      partnerId: partner || undefined,
      preferredInstructorId: preferred || null,
      checkout: "Full",
    };
  }
  function addToCart() {
    if (!body.current?.closest("form")?.reportValidity()) return;
    onCart([
      ...cart,
      { key: crypto.randomUUID(), title, price: total, input: current() },
    ]);
    close();
  }
  function remove(key: string) {
    const rest = cart.filter((item) => item.key !== key);
    retryKey.current = "";
    onCart(rest);
    if (cartOnly && !rest.length) close();
  }
  const stepLabel: Record<StepKey, string> = {
    lesson: course ? tr("Course") : tr("Your lesson"),
    when: tr("Date & time"),
    skiers: tr("Who's skiing"),
    pay: tr("Pay"),
  };
  const canContinue =
    !busy &&
    (step !== "when" || !!quote) &&
    !!school.settings.publicEnabled &&
    lessons > 0;
  const cta =
    step === "pay"
      ? busy
        ? t("paying")
        : t("pay", { amount: euro(dueNow, l) })
      : t("next");

  return (
    <dialog
      ref={sheet}
      className="bk-sheet"
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <form className="bk" onSubmit={next}>
        <header className="bk-top">
          <button
            type="button"
            className="bk-icon"
            aria-label={stepIndex ? t("back") : tr("Close")}
            onClick={() => {
              setError("");
              if (stepIndex) setStepIndex(stepIndex - 1);
              else close();
            }}
          >
            {stepIndex ? <ArrowLeft size={19} /> : <X size={19} />}
          </button>
          <div className="bk-title">
            <small>
              {cartOnly
                ? tr("{count} lessons", { count: cart.length })
                : (course ? t("groupType") : t("privateType")) +
                  " · " +
                  tr("Step {step} of {count}", {
                    step: stepIndex + 1,
                    count: steps.length,
                  })}
            </small>
            <h2>{title}</h2>
          </div>
          {stepIndex > 0 && (
            <button
              type="button"
              className="bk-icon"
              aria-label={tr("Close")}
              onClick={close}
            >
              <X size={19} />
            </button>
          )}
        </header>
        <ol
          className="bk-progress"
          aria-label={tr("Booking steps")}
          hidden={cartOnly}
        >
          {steps.map((key, n) => (
            <li
              key={key}
              className={cn(
                n < stepIndex && "done",
                n === stepIndex && "current",
              )}
              aria-current={n === stepIndex ? "step" : undefined}
            >
              <button
                type="button"
                disabled={n >= stepIndex || busy}
                onClick={() => setStepIndex(n)}
              >
                <i>{n < stepIndex ? <Check size={13} /> : n + 1}</i>
                <span>{stepLabel[key]}</span>
              </button>
            </li>
          ))}
        </ol>

        <div className="bk-body" ref={body}>
          <div className="bk-main">
            {step === "lesson" && !course && p && (
              <>
                <Section
                  title={tr("How long?")}
                  hint={tr("Prices are for the whole group.")}
                >
                  <div className="bk-tiles" role="radiogroup">
                    {p.durations.map((d) => (
                      <button
                        type="button"
                        role="radio"
                        aria-checked={d === duration}
                        key={d}
                        className={cn("bk-tile", d === duration && "on")}
                        onClick={() => {
                          if (d === duration) return;
                          edit();
                          setDuration(d);
                        }}
                      >
                        <strong>{hours(d)}</strong>
                        <small>
                          {euro(
                            price(
                              p,
                              d,
                              qty,
                              date || firstDay,
                              school.settings,
                              "Online storefront",
                            ),
                            l,
                          )}
                        </small>
                      </button>
                    ))}
                  </div>
                </Section>
                <Section
                  title={t("quantity")}
                  hint={tr("Up to {count} people share one instructor.", {
                    count: p.maxParticipants,
                  })}
                >
                  <Stepper
                    value={qty}
                    min={1}
                    max={maxQty}
                    label={t("quantity")}
                    onChange={(value) => {
                      edit();
                      setQty(value);
                    }}
                  />
                </Section>
                {school.settings.locations.length > 1 && (
                  <Section title={t("meeting")}>
                    <div className="bk-cards" role="radiogroup">
                      {school.settings.locations.map((x) => (
                        <button
                          type="button"
                          role="radio"
                          aria-checked={x.id === locationId}
                          key={x.id}
                          className={cn("bk-card", x.id === locationId && "on")}
                          onClick={() => {
                            if (x.id === locationId) return;
                            edit();
                            setLocation(x.id);
                            setPreferred("");
                          }}
                        >
                          <MapPin size={18} />
                          <span>
                            <strong>{x.name}</strong>
                            <small>{x.meetingPoint}</small>
                          </span>
                          {x.id === locationId && <Check size={16} />}
                        </button>
                      ))}
                    </div>
                  </Section>
                )}
                <Section
                  title={tr("Lesson language")}
                  hint={tr("We match you with an instructor who speaks it.")}
                >
                  <div className="bk-chips" role="radiogroup">
                    <button
                      type="button"
                      role="radio"
                      aria-checked={!teachIn}
                      className={cn("bk-chip", !teachIn && "on")}
                      onClick={() => {
                        edit();
                        setTeachIn("");
                      }}
                    >
                      {tr("No preference")}
                    </button>
                    {spoken.map((x) => (
                      <button
                        type="button"
                        role="radio"
                        aria-checked={teachIn === x}
                        key={x}
                        className={cn("bk-chip", teachIn === x && "on")}
                        onClick={() => {
                          edit();
                          setTeachIn(x);
                          if (
                            preferred &&
                            !school.instructors
                              .find((i) => i.id === preferred)
                              ?.languages.includes(x)
                          )
                            setPreferred("");
                        }}
                      >
                        <LanguageFlag language={x} />
                        {x.toUpperCase()}
                      </button>
                    ))}
                  </div>
                </Section>
                <Section
                  title={t("prefer")}
                  hint={tr(
                    "Optional. Leave it open for the widest choice of times.",
                  )}
                >
                  <div className="bk-people" role="radiogroup">
                    <button
                      type="button"
                      role="radio"
                      aria-checked={!preferred}
                      className={cn("bk-person", !preferred && "on")}
                      onClick={() => {
                        edit();
                        setPreferred("");
                      }}
                    >
                      <span className="bk-any">
                        <Sparkles size={18} />
                      </span>
                      <span>
                        <strong>{t("any")}</strong>
                        <small>{tr("Most start times")}</small>
                      </span>
                    </button>
                    {(showAllInstructors
                      ? instructors
                      : instructors.slice(0, 5)
                    ).map((i) => (
                      <button
                        type="button"
                        role="radio"
                        aria-checked={preferred === i.id}
                        key={i.id}
                        className={cn("bk-person", preferred === i.id && "on")}
                        onClick={() => {
                          edit();
                          setPreferred(i.id);
                        }}
                      >
                        <Avatar name={i.name} color={i.color} />
                        <span>
                          <strong>{i.name}</strong>
                          <small>
                            {i.languages.slice(0, 4).map((x) => (
                              <LanguageFlag key={x} language={x} />
                            ))}
                          </small>
                        </span>
                      </button>
                    ))}
                  </div>
                  {instructors.length > 5 && (
                    <button
                      type="button"
                      className="bk-more"
                      onClick={() => setShowAll(!showAllInstructors)}
                    >
                      {showAllInstructors
                        ? tr("Show fewer")
                        : tr("Show all {count} instructors", {
                            count: instructors.length,
                          })}
                      <ChevronDown
                        size={15}
                        className={cn(showAllInstructors && "flip")}
                      />
                    </button>
                  )}
                </Section>
              </>
            )}

            {step === "lesson" && course && (
              <>
                <Section title={tr("Programme")}>
                  <ol className="bk-programme">
                    {course.sessions.map((s, n) => (
                      <li key={n}>
                        <CalendarDays size={16} />
                        <strong>
                          {formatDay(
                            s.date,
                            { weekday: "long", day: "numeric", month: "long" },
                            l,
                          )}
                        </strong>
                        <span>
                          {clock(s.start)}–{clock(s.start + s.duration)}
                        </span>
                      </li>
                    ))}
                  </ol>
                  <div className="bk-facts">
                    <span>
                      <Users size={15} />
                      {t("ages", { min: course.minAge, max: course.maxAge })}
                    </span>
                    <span>
                      <MountainSnow size={15} />
                      {t(course.level)}
                    </span>
                    <span>
                      <LanguageFlag language={course.language} />
                      {tr(languageNames[course.language])}
                    </span>
                    <span className={cn(course.seats <= 3 && "low")}>
                      {t("remaining", { count: course.seats })}
                    </span>
                  </div>
                </Section>
                <Section
                  title={t("quantity")}
                  hint={tr("{price} per person", {
                    price: euro(
                      channelRate(
                        course,
                        course.price,
                        "Online storefront",
                        course.sessions[0].date,
                      ),
                      l,
                    ),
                  })}
                >
                  <Stepper
                    value={qty}
                    min={1}
                    max={maxQty}
                    label={t("quantity")}
                    onChange={setQty}
                  />
                </Section>
              </>
            )}

            {step === "when" && p && (
              <>
                <Section title={t("date")}>
                  <div className="bk-calendar">
                    <div className="bk-month">
                      <button
                        type="button"
                        className="bk-icon"
                        aria-label={tr("Previous month")}
                        disabled={month <= monthOf(firstDay)}
                        onClick={() => setMonth(shiftMonth(month, -1))}
                      >
                        <ChevronLeft size={18} />
                      </button>
                      <strong>
                        {formatDay(
                          month + "-01",
                          { month: "long", year: "numeric" },
                          l,
                        )}
                      </strong>
                      <button
                        type="button"
                        className="bk-icon"
                        aria-label={tr("Next month")}
                        disabled={month >= monthOf(range.end)}
                        onClick={() => setMonth(shiftMonth(month, 1))}
                      >
                        <ChevronRight size={18} />
                      </button>
                    </div>
                    <div className="bk-weekdays" aria-hidden>
                      {monthDays("2027-02")
                        .slice(0, 7)
                        .map((d) => (
                          <span key={d}>
                            {formatDay(d, { weekday: "narrow" }, l)}
                          </span>
                        ))}
                    </div>
                    <div
                      className={cn("bk-days", daysLoading && "loading")}
                      role="grid"
                      aria-label={t("date")}
                    >
                      {monthDays(month).map((d, n) => {
                        if (!d) return <span key={"blank" + n} />;
                        const info = days[d];
                        const out = d < firstDay || d > range.end;
                        const full = !out && !!info && info.count === 0;
                        return (
                          <button
                            type="button"
                            key={d}
                            aria-label={formatDay(
                              d,
                              {
                                weekday: "long",
                                day: "numeric",
                                month: "long",
                              },
                              l,
                            )}
                            aria-pressed={d === date}
                            disabled={out || full}
                            className={cn(
                              d === date && "on",
                              info && info.count > 0 && "open",
                              full && "full",
                              d === today && "today",
                            )}
                            onClick={() => {
                              if (d === date) return;
                              setQuotes(null);
                              setQuote(null);
                              setError("");
                              retryKey.current = "";
                              setDate(d);
                              // On a phone the times sit below the fold.
                              if (matchMedia("(max-width: 900px)").matches)
                                requestAnimationFrame(() =>
                                  times.current?.scrollIntoView({
                                    behavior: "smooth",
                                    block: "start",
                                  }),
                                );
                            }}
                          >
                            <strong>{Number(d.slice(8))}</strong>
                            <small>
                              {info?.from != null && info.count > 0
                                ? euro(info.from, l).replace(/[.,]00(?!\d)/, "")
                                : full
                                  ? tr("Full")
                                  : " "}
                            </small>
                          </button>
                        );
                      })}
                    </div>
                    <p className="bk-legend">
                      <i className="open" /> {tr("Times available")}
                      <i className="full" /> {tr("Fully booked")}
                    </p>
                  </div>
                </Section>
                <div ref={times} />
                <Section
                  title={t("availability")}
                  hint={
                    date
                      ? formatDay(
                          date,
                          { weekday: "long", day: "numeric", month: "long" },
                          l,
                        ) +
                        " · " +
                        hours(duration)
                      : tr("Pick a day to see the start times.")
                  }
                >
                  {!date ? null : !quotes ? (
                    <div className="bk-slots">
                      {Array.from({ length: 6 }, (_, n) => (
                        <span key={n} className="bk-slot skeleton" />
                      ))}
                    </div>
                  ) : quotes.length === 0 ? (
                    <p className="bk-empty">{infoError || t("noSlots")}</p>
                  ) : (
                    [
                      [tr("Morning"), quotes.filter((q) => q.start < 720)],
                      [tr("Afternoon"), quotes.filter((q) => q.start >= 720)],
                    ].map(([label, list]) =>
                      (list as Quote[]).length ? (
                        <div className="bk-slot-group" key={label as string}>
                          <small>{label as string}</small>
                          <div className="bk-slots">
                            {(list as Quote[]).map((q) => (
                              <button
                                type="button"
                                key={q.start}
                                aria-label={clock(q.start)}
                                aria-pressed={q.start === quote?.start}
                                className={cn(
                                  "bk-slot",
                                  q.start === quote?.start && "on",
                                )}
                                onClick={() => {
                                  setQuote(q);
                                  setError("");
                                  retryKey.current = "";
                                }}
                              >
                                <strong>{clock(q.start)}</strong>
                                <small>
                                  {tr("until {time}", {
                                    time: clock(q.start + duration),
                                  })}
                                </small>
                                {q.preferredAvailable && (
                                  <Check
                                    size={13}
                                    aria-label={t("preferred")}
                                  />
                                )}
                              </button>
                            ))}
                          </div>
                        </div>
                      ) : null,
                    )
                  )}
                </Section>
              </>
            )}

            {step === "skiers" &&
              people.map((person, n) => (
                <fieldset key={n} className="bk-skier">
                  <legend>
                    <span className="bk-skier-badge">
                      <UserRound size={15} />
                    </span>
                    {t("participant", { number: n + 1 })}
                  </legend>
                  <div className="form-grid">
                    <NameFields
                      person={person}
                      firstLabel={t("firstName")}
                      lastLabel={t("lastName")}
                      onChange={(name) => setPerson(n, name)}
                    />
                    <Field label={t("age")}>
                      <input
                        required
                        type="number"
                        inputMode="numeric"
                        min={minAge}
                        max={maxAge}
                        value={person.age || ""}
                        onChange={(e) =>
                          setPerson(n, { age: Number(e.target.value) })
                        }
                      />
                    </Field>
                    <Field label={t("sex")}>
                      <select
                        value={person.sex ?? "Not specified"}
                        onChange={(event) =>
                          setPerson(n, {
                            sex: event.target.value as Person["sex"],
                          })
                        }
                      >
                        {sexes.map((value) => (
                          <option key={value} value={value}>
                            {t(
                              value === "Female"
                                ? "female"
                                : value === "Male"
                                  ? "male"
                                  : "unspecified",
                            )}
                          </option>
                        ))}
                      </select>
                    </Field>
                  </div>
                  <div className="bk-field">
                    <span>{t("level")}</span>
                    <div className="bk-levels" role="radiogroup">
                      {(course ? [course.level] : levels).map((v) => (
                        <button
                          type="button"
                          role="radio"
                          aria-checked={person.level === v}
                          key={v}
                          className={cn(
                            "bk-level",
                            levelTone[v],
                            person.level === v && "on",
                          )}
                          onClick={() => setPerson(n, { level: v })}
                        >
                          <i />
                          <strong>{t(v)}</strong>
                          <small>{tr(levelHint[v])}</small>
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="bk-field">
                    <span>{t("preferredLanguage")}</span>
                    <div className="bk-chips" role="radiogroup">
                      {languages.map((x) => (
                        <button
                          type="button"
                          role="radio"
                          aria-checked={person.language === x}
                          key={x}
                          className={cn(
                            "bk-chip",
                            person.language === x && "on",
                          )}
                          onClick={() => setPerson(n, { language: x })}
                        >
                          <LanguageFlag language={x} />
                          {tr(languageNames[x])}
                        </button>
                      ))}
                    </div>
                  </div>
                </fieldset>
              ))}

            {step === "pay" && (
              <>
                <Section
                  title={t("buyer")}
                  hint={tr("We send the voucher and any updates here.")}
                >
                  {people[0]?.name.trim() &&
                    contact.name.trim() !== people[0].name.trim() && (
                      <button
                        type="button"
                        className="bk-more bk-same"
                        onClick={() =>
                          setContact({
                            ...contact,
                            name: people[0].name,
                            firstName: people[0].firstName,
                            lastName: people[0].lastName,
                          })
                        }
                      >
                        <UserRound size={15} />
                        {tr("I'm paying: {name}", { name: people[0].name })}
                      </button>
                    )}
                  <div className="form-grid">
                    <NameFields
                      person={contact}
                      firstLabel={t("firstName")}
                      lastLabel={t("lastName")}
                      onChange={(name) => setContact({ ...contact, ...name })}
                    />
                    <Field label={t("email")}>
                      <input
                        required
                        type="email"
                        autoComplete="email"
                        value={contact.email}
                        onChange={(e) =>
                          setContact({ ...contact, email: e.target.value })
                        }
                      />
                    </Field>
                    <Field label={t("phone")}>
                      <input
                        type="tel"
                        autoComplete="tel"
                        value={contact.phone}
                        onChange={(e) =>
                          setContact({ ...contact, phone: e.target.value })
                        }
                      />
                    </Field>
                    <TaxCodeField
                      value={contact.taxCode}
                      required={school.settings.requireTaxCode !== false}
                      onChange={(taxCode) =>
                        setContact({ ...contact, taxCode })
                      }
                      nonResident={contact.nonResident}
                      onNonResident={(nonResident) =>
                        setContact({
                          ...contact,
                          nonResident,
                          taxCode: nonResident ? undefined : contact.taxCode,
                        })
                      }
                    />
                    <Field label={t("preferredLanguage")}>
                      <select
                        value={contact.language}
                        onChange={(e) =>
                          setContact({
                            ...contact,
                            language: e.target.value as Language,
                          })
                        }
                      >
                        {languages.map((x) => (
                          <option key={x} value={x}>
                            {tr(languageNames[x])}
                          </option>
                        ))}
                      </select>
                    </Field>
                  </div>
                  <label className="check bk-check">
                    <input
                      type="checkbox"
                      checked={smsOptIn}
                      onChange={(event) => setSmsOptIn(event.target.checked)}
                    />
                    {tr("Send me SMS updates about this booking")}
                  </label>
                </Section>
                <Section title={tr("Payment")}>
                  {school.checkoutMode === "stripe" ? (
                    <p className="bk-secure">
                      <LockKeyhole size={16} />
                      {t("stripePayment")}
                    </p>
                  ) : school.demo ? (
                    <div className="bk-secure">
                      <LockKeyhole size={16} />
                      <span>{t("demoPayment")}</span>
                      <select
                        aria-label={t("simulate")}
                        value={fail ? "fail" : "success"}
                        onChange={(e) => setFail(e.target.value === "fail")}
                      >
                        <option value="success">{t("success")}</option>
                        <option value="fail">{t("failure")}</option>
                      </select>
                    </div>
                  ) : null}
                  <ul className="bk-trust">
                    <li>
                      <ShieldCheck size={16} />
                      {tr("Instant confirmation and a voucher for your phone")}
                    </li>
                    <li>
                      <Users size={16} />
                      {tr("Your instructor gets every skier's level")}
                    </li>
                  </ul>
                </Section>
              </>
            )}
            <ErrorText error={error} />
          </div>

          <aside className={cn("bk-summary", summaryOpen && "open")}>
            <button
              type="button"
              className="bk-summary-toggle"
              aria-expanded={summaryOpen}
              onClick={() => setSummaryOpen(!summaryOpen)}
            >
              <span>
                {cart.length
                  ? tr("{count} lessons", { count: lessons })
                  : tr("Your booking")}
                <small>
                  {[
                    date &&
                      formatDay(date, { day: "numeric", month: "short" }, l),
                    start !== undefined && clock(start),
                    qty === 1
                      ? tr("1 person")
                      : tr("{count} people", { count: qty }),
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </small>
              </span>
              <strong>{euro(dueNow, l)}</strong>
              <ChevronDown size={17} className={cn(summaryOpen && "flip")} />
            </button>
            <div className="bk-summary-body">
              {!cartOnly && (
                <div className="bk-summary-head">
                  <span className="bk-summary-icon">
                    {course ? (
                      <Users size={20} />
                    ) : p?.discipline === "Snowboard" ? (
                      <Snowflake size={20} />
                    ) : (
                      <MountainSnow size={20} />
                    )}
                  </span>
                  <span>
                    <strong>{title}</strong>
                    <small>{course ? t("groupType") : t("privateType")}</small>
                  </span>
                </div>
              )}
              {!cartOnly && (
                <dl>
                  <Row icon={<CalendarDays size={15} />} label={t("date")}>
                    {course
                      ? course.sessions.length > 1
                        ? formatDay(course.sessions[0].date, undefined, l) +
                          " → " +
                          formatDay(course.sessions.at(-1)!.date, undefined, l)
                        : formatDay(course.sessions[0].date, undefined, l)
                      : date
                        ? formatDay(date, undefined, l)
                        : "—"}
                  </Row>
                  <Row icon={<Clock3 size={15} />} label={tr("Time")}>
                    {start !== undefined
                      ? clock(start) + "–" + clock(start + duration)
                      : hours(duration)}
                  </Row>
                  <Row icon={<Users size={15} />} label={t("quantity")}>
                    {qty}
                  </Row>
                  <Row icon={<MapPin size={15} />} label={t("meeting")}>
                    {place?.meetingPoint ?? place?.name ?? "—"}
                  </Row>
                  {!course && (
                    <Row
                      icon={<UserRound size={15} />}
                      label={tr("Instructor")}
                    >
                      {instructor?.name ?? t("any")}
                      {teachIn && (
                        <>
                          {" · "}
                          <LanguageFlag language={teachIn} />
                        </>
                      )}
                    </Row>
                  )}
                </dl>
              )}
              {cart.length > 0 && (
                <div className="bk-cart">
                  <small>
                    {cartOnly ? tr("Lessons") : tr("Also in your cart")}
                  </small>
                  <ul>
                    {cart.map((item) => (
                      <li key={item.key}>
                        <span>
                          <strong>{item.title}</strong>
                          <small>
                            {formatDay(
                              item.input.date,
                              {
                                weekday: "short",
                                day: "numeric",
                                month: "short",
                              },
                              l,
                            )}{" "}
                            · {clock(item.input.start)} ·{" "}
                            {item.input.participants.length === 1
                              ? tr("1 person")
                              : tr("{count} people", {
                                  count: item.input.participants.length,
                                })}
                          </small>
                        </span>
                        <span>{euro(item.price, l)}</span>
                        <button
                          type="button"
                          className="bk-remove"
                          aria-label={tr("Remove {name}", { name: item.title })}
                          disabled={busy}
                          onClick={() => remove(item.key)}
                        >
                          <X size={14} />
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              <div className="bk-prices">
                {!cartOnly && (
                  <div>
                    <span>{t("lessonPrice")}</span>
                    <span>{euro(total, l)}</span>
                  </div>
                )}
                {cart.length > 0 && (
                  <div>
                    <span>{tr("Cart ({count})", { count: cart.length })}</span>
                    <span>{euro(cartTotal, l)}</span>
                  </div>
                )}
                {fee > 0 && (
                  <div>
                    <span>
                      {t("serviceFee")}
                      {lessons > 1 ? " × " + lessons : ""}
                    </span>
                    <span>{euro(fee * lessons, l)}</span>
                  </div>
                )}
                <div className="bk-total">
                  <strong>{t("payToday")}</strong>
                  <strong>{euro(dueNow, l)}</strong>
                </div>
              </div>
            </div>
            <div className="bk-actions">
              <div className="bk-actions-total">
                <small>{t("total")}</small>
                <strong>{euro(dueNow, l)}</strong>
              </div>
              <Button type="submit" disabled={!canContinue}>
                {cta} <ArrowRight size={16} />
              </Button>
              {canCart && step === "skiers" && (
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy}
                  onClick={addToCart}
                >
                  <ShoppingBag size={16} />{" "}
                  {tr("Add to cart and keep browsing")}
                </Button>
              )}
            </div>
          </aside>
        </div>
      </form>
    </dialog>
  );
}

function announce() {
  const channel = new BroadcastChannel("skioffice-school");
  channel.postMessage("booking");
  channel.close();
}

function Section({
  title,
  hint,
  children,
}: {
  title: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <section className="bk-section">
      <header>
        <h3>{title}</h3>
        {hint && <p>{hint}</p>}
      </header>
      {children}
    </section>
  );
}

function Row({
  icon,
  label,
  children,
}: {
  icon: ReactNode;
  label: string;
  children: ReactNode;
}) {
  return (
    <div>
      <dt>
        {icon}
        {label}
      </dt>
      <dd>{children}</dd>
    </div>
  );
}

function Stepper({
  value,
  min,
  max,
  label,
  onChange,
}: {
  value: number;
  min: number;
  max: number;
  label: string;
  onChange: (value: number) => void;
}) {
  const { tr } = useUi();
  return (
    <div className="bk-stepper" role="group" aria-label={label}>
      <button
        type="button"
        aria-label={tr("Fewer")}
        disabled={value <= min}
        onClick={() => onChange(value - 1)}
      >
        <Minus size={17} />
      </button>
      <output aria-live="polite">{value}</output>
      <button
        type="button"
        aria-label={tr("More")}
        disabled={value >= max}
        onClick={() => onChange(value + 1)}
      >
        <Plus size={17} />
      </button>
    </div>
  );
}
