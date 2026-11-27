"use client";
import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
} from "react";
import { NextIntlClientProvider, useLocale, useTranslations } from "next-intl";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  Check,
  ChevronRight,
  Clock3,
  Globe2,
  LockKeyhole,
  MapPin,
  MountainSnow,
  Snowflake,
  Users,
} from "lucide-react";
import {
  clock,
  euro,
  formatDay,
  languageNames,
  languages,
  levels,
  shiftDate,
  type BookingInput,
  type Language,
  type Person,
  type PublicSchool,
  type Voucher,
} from "@/lib/model";
import { price } from "@/lib/rules";
import {
  checkout,
  errorMessage,
  fetchPublic,
  schoolRequest,
} from "@/lib/client";
import { messages } from "@/lib/messages";
import {
  Avatar,
  Brand,
  Button,
  Dialog,
  Empty,
  ErrorText,
  Field,
  Progress,
  cn,
} from "./ui";
import { emptyPerson, VoucherView } from "./booking";

export function Storefront() {
  const [school, setSchool] = useState<PublicSchool>();
  const [locale, setLocale] = useState<Language>("en");
  const [error, setError] = useState("");
  const refresh = () =>
    fetchPublic()
      .then((value) => {
        setSchool(value);
        setError("");
      })
      .catch((e) => setError(errorMessage(e)));
  useEffect(() => {
    const id = setTimeout(() => void refresh(), 0);
    const saved = localStorage.getItem("piste-language");
    if (languages.includes(saved as Language))
      setTimeout(() => setLocale(saved as Language), 0);
    return () => clearTimeout(id);
  }, []);
  const current = school?.settings.languages.includes(locale)
    ? locale
    : (school?.settings.languages[0] ?? locale);
  return (
    <NextIntlClientProvider
      locale={current}
      messages={messages[current]}
      timeZone="Europe/Rome"
    >
      <Store
        school={school}
        error={error}
        refresh={refresh}
        setLocale={(l) => {
          setLocale(l);
          localStorage.setItem("piste-language", l);
        }}
      />
    </NextIntlClientProvider>
  );
}
function Store({
  school,
  error,
  refresh,
  setLocale,
}: {
  school?: PublicSchool;
  error: string;
  refresh: () => Promise<void>;
  setLocale: (l: Language) => void;
}) {
  const t = useTranslations();
  const l = useLocale() as Language;
  const [filter, setFilter] = useState("All");
  const [selection, setSelection] = useState("");
  const [confirmation, setConfirmation] = useState<Voucher | null>(null);
  const [visibleInstructors, setVisible] = useState(6);
  const settings = school?.settings;
  const select = (id: string) => {
    setConfirmation(null);
    setSelection(id);
  };
  const close = () => {
    setSelection("");
    void refresh();
  };
  const lessonName = (id: string, name: string) =>
    id === "ski-private" && name === "Private ski lesson"
      ? t("skiPrivate")
      : id === "board-private" && name === "Private snowboard lesson"
        ? t("boardPrivate")
        : name;
  const title =
    settings?.storefrontTitle === "Find your feet in the Dolomites."
      ? t("heading")
      : (settings?.storefrontTitle ?? t("heading"));
  const description =
    settings?.storefrontCopy ===
    "Private lessons and small group courses with local instructors in the heart of Val Gardena."
      ? t("intro")
      : (settings?.storefrontCopy ?? t("intro"));
  const products =
    school?.products.filter(
      (p) => filter === "All" || filter === p.discipline,
    ) ?? [];
  const courses =
    school?.courses.filter(
      (c) => filter === "All" || filter === c.discipline,
    ) ?? [];
  return (
    <div
      className="store"
      lang={l}
      style={{ "--accent": settings?.color ?? "#1765e9" } as CSSProperties}
    >
      <header className="store-header">
        <div className="store-frame store-header-inner">
          <a href="/storefront" className="store-logo">
            {settings?.logoUrl ? (
              <span
                className="school-custom-logo"
                style={{ backgroundImage: `url("${settings.logoUrl}")` }}
              />
            ) : (
              <MountainSnow size={29} />
            )}
            <span>
              <strong>{settings?.name ?? "Scuola Sci Seceda"}</strong>
              <small>{t("location")}</small>
            </span>
          </a>
          <nav aria-label={t("lessons")}>
            <a href="#lessons">{t("lessons")}</a>
            <a href="#instructors">{t("team")}</a>
            <a href="#contact">{t("contact")}</a>
          </nav>
          <div className="store-header-actions">
            <label className="store-language">
              <Globe2 size={17} />
              <select
                aria-label={t("language")}
                value={l}
                onChange={(e) => setLocale(e.target.value as Language)}
              >
                {(settings?.languages ?? languages).map((x) => (
                  <option key={x} value={x}>
                    {x.toUpperCase()}
                  </option>
                ))}
              </select>
            </label>
            <Button asChild>
              <a href="#lessons">
                {t("book")} <ArrowRight size={15} />
              </a>
            </Button>
          </div>
        </div>
      </header>
      <section className="store-hero">
        <Image
          src="/seceda.webp"
          alt={t("photo")}
          fill
          priority
          sizes="100vw"
          className="store-hero-photo"
        />
        <div className="store-hero-shade" />
        <div className="store-frame store-hero-inner">
          <span className="store-eyebrow">
            <MapPin size={15} /> {t("location")}
          </span>
          <h1>{title}</h1>
          <p>{description}</p>
          <Button asChild>
            <a href="#lessons">
              {t("browse")} <ArrowDown size={17} />
            </a>
          </Button>
        </div>
      </section>
      <main className="store-frame store-main">
        {!school &&
          (error ? (
            <div className="panel load-error">
              <ErrorText error={error} />
              <Button onClick={() => void refresh()}>Retry</Button>
            </div>
          ) : (
            <Progress />
          ))}
        {school && (
          <>
            <section id="lessons" className="store-section">
              <header className="store-section-heading">
                <div>
                  <div className="store-kicker">{t("find")}</div>
                  <h2>{t("catalog")}</h2>
                  <p>{t("catalogText")}</p>
                </div>
                <div className="segmented">
                  {[
                    ["All", "all"],
                    ["Ski", "ski"],
                    ["Snowboard", "snow"],
                  ].map(([f, key]) => (
                    <button
                      key={f}
                      className={filter === f ? "selected" : ""}
                      onClick={() => setFilter(f)}
                    >
                      {t(key)}
                    </button>
                  ))}
                </div>
              </header>
              {!settings?.publicEnabled && (
                <div className="notice warning">{t("closed")}</div>
              )}
              <div className="catalog-grid">
                {products.map((p) => (
                  <article className="catalog-card" key={p.id}>
                    <span className="tile-icon blue">
                      {p.discipline === "Ski" ? (
                        <MountainSnow size={22} />
                      ) : (
                        <Snowflake size={21} />
                      )}
                    </span>
                    <small className="catalog-type">{t("privateType")}</small>
                    <h3>{lessonName(p.id, p.name)}</h3>
                    <p>
                      <Users size={16} />{" "}
                      {t("guests", { count: p.maxParticipants })}
                    </p>
                    <p>
                      <Clock3 size={16} />{" "}
                      {t("minute", { count: p.durations[0] })} –{" "}
                      {t("minute", { count: p.durations.at(-1)! })}
                    </p>
                    <footer>
                      <span>
                        <strong>{euro(p.base, l)}</strong>
                        <small>{t("perHour")}</small>
                      </span>
                      <Button
                        size="small"
                        variant="outline"
                        disabled={!settings?.publicEnabled}
                        onClick={() => select(p.id)}
                      >
                        {t("calendar")} <ChevronRight size={15} />
                      </Button>
                    </footer>
                  </article>
                ))}
                {courses.map((c) => (
                  <article className="catalog-card" key={c.id}>
                    <span className="tile-icon green">
                      <Users size={22} />
                    </span>
                    <small className="catalog-type">{t("groupType")}</small>
                    <h3>{c.name}</h3>
                    <p>
                      <CalendarDays size={16} />{" "}
                      {formatDay(c.sessions[0].date, undefined, l)} ·{" "}
                      {t("sessions", { count: c.sessions.length })}
                    </p>
                    <p>
                      <Users size={16} />{" "}
                      {t("ages", { min: c.minAge, max: c.maxAge })} ·{" "}
                      {c.seats ? t("seats", { count: c.seats }) : t("full")}
                    </p>
                    <footer>
                      <span>
                        <strong>{euro(c.price, l)}</strong>
                        <small>{t("perPerson")}</small>
                      </span>
                      <Button
                        size="small"
                        variant="outline"
                        disabled={!c.seats || !settings?.publicEnabled}
                        onClick={() => select(c.id)}
                      >
                        {c.seats ? t("details") : t("full")}{" "}
                        <ChevronRight size={15} />
                      </Button>
                    </footer>
                  </article>
                ))}
              </div>
            </section>
            <section className="school-intro">
              <span className="intro-icon">
                <MountainSnow size={35} />
              </span>
              <div>
                <h2>{t("local")}</h2>
                <p>{t("localDescription")}</p>
              </div>
              <span>
                <MapPin size={16} /> {t("location")}
              </span>
            </section>
            <section id="instructors" className="store-section">
              <header className="store-section-heading">
                <div>
                  <h2>{t("meet")}</h2>
                  <p>{t("meetText")}</p>
                </div>
                {school.instructors.length > 6 && (
                  <Button
                    variant="outline"
                    onClick={() =>
                      setVisible(
                        visibleInstructors > 6 ? 6 : school.instructors.length,
                      )
                    }
                  >
                    {visibleInstructors > 6
                      ? t("team") + " · 6"
                      : t("team") + " · " + school.instructors.length}
                  </Button>
                )}
              </header>
              <div className="store-team">
                {school.instructors.slice(0, visibleInstructors).map((i) => (
                  <article key={i.id}>
                    <Avatar name={i.name} size="large" color={i.color} />
                    <div>
                      <h3>{i.name}</h3>
                      <p>
                        {i.disciplines
                          .map((d) => t(d === "Ski" ? "ski" : "snow"))
                          .join(" / ")}{" "}
                        · {i.languages.map((x) => x.toUpperCase()).join(" / ")}
                      </p>
                      <small>{i.specializations}</small>
                    </div>
                  </article>
                ))}
              </div>
            </section>
          </>
        )}
      </main>
      <footer className="store-footer" id="contact">
        <div className="store-frame">
          <div>
            <MountainSnow size={27} />
            <h3>{settings?.name ?? "Scuola Sci Seceda"}</h3>
            <p>{t("location")}</p>
          </div>
          <div>
            <strong>{t("contact")}</strong>
            <a href={"mailto:" + settings?.email}>{settings?.email}</a>
            <a href={"tel:" + settings?.phone}>{settings?.phone}</a>
          </div>
          <div>
            <strong>{t("open")}</strong>
            {settings && (
              <p>
                {clock(settings.open)}–{clock(settings.close)}
              </p>
            )}
            {school?.demo && (
              <Link href="/">
                <ArrowLeft size={15} /> {t("admin")}
              </Link>
            )}
          </div>
        </div>
      </footer>
      {school && selection && (
        <Checkout
          key={selection}
          id={selection}
          school={school}
          title={lessonName(
            selection,
            school.products.find((p) => p.id === selection)?.name ??
              school.courses.find((c) => c.id === selection)?.name ??
              "",
          )}
          close={close}
          onConfirm={(v) => {
            setSelection("");
            setConfirmation(v);
            void refresh();
          }}
        />
      )}
      {confirmation && (
        <Dialog
          title={t("confirmation")}
          onClose={() => setConfirmation(null)}
          wide
        >
          <div className="dialog-form">
            <VoucherView
              value={confirmation}
              name={settings?.name ?? "Scuola Sci Seceda"}
              onBack={() => setConfirmation(null)}
            />
          </div>
        </Dialog>
      )}
      {school?.demo && (
        <div className="store-demo">
          <Brand />
          <span>{t("demo")}</span>
          <Link href="/">
            {t("admin")} <ArrowRight size={13} />
          </Link>
        </div>
      )}
    </div>
  );
}
type Quote = { start: number; price: number; preferredAvailable: boolean };
function Checkout({
  id,
  school,
  title,
  close,
  onConfirm,
}: {
  id: string;
  school: PublicSchool;
  title: string;
  close: () => void;
  onConfirm: (v: Voucher) => void;
}) {
  const t = useTranslations();
  const l = useLocale() as Language;
  const p = school.products.find((p) => p.id === id);
  const course = school.courses.find((c) => c.id === id);
  const [step, setStep] = useState(1);
  const [date, setDate] = useState(
    course?.sessions[0].date ?? school.settings.demoDate,
  );
  const [duration, setDuration] = useState(
    course?.sessions[0].duration ??
      (p?.durations.includes(120) ? 120 : (p?.durations[0] ?? 120)),
  );
  const [locationId, setLocation] = useState(
    course?.locationId ?? school.settings.locations[0].id,
  );
  const [qty, setQty] = useState(1);
  const [preferred, setPreferred] = useState("");
  const [quote, setQuote] = useState<Quote | null>(null);
  const [quotes, setQuotes] = useState<Quote[] | null>(null);
  const [error, setError] = useState("");
  const [infoError, setInfoError] = useState("");
  const [people, setPeople] = useState<Person[]>([
    emptyPerson(l, course?.minAge, course?.level),
  ]);
  const [contact, setContact] = useState<BookingInput["customer"]>({
    name: "",
    email: "",
    phone: "",
    language: l,
  });
  const [mode, setMode] = useState<"Deposit" | "Full">("Deposit");
  const [fail, setFail] = useState(false);
  const [busy, setBusy] = useState(false);
  const retryKey = useRef("");
  const availableInstructors = school.instructors.filter(
    (i) =>
      p &&
      i.disciplines.includes(p.discipline) &&
      i.locations.includes(locationId),
  );
  const selectedLocation = school.settings.locations.find(
    (x) => x.id === locationId,
  );
  const total = course
    ? course.price * qty
    : (quote?.price ??
      (p ? price(p, duration, qty, date, school.settings) : 0));
  const dueNow =
    mode === "Deposit"
      ? Math.max(1, Math.round((total * school.settings.deposit) / 100))
      : total;
  useEffect(() => {
    if (!p || !date) return;
    const controller = new AbortController();
    const query = new URLSearchParams({
      view: "slots",
      productId: p.id,
      date,
      duration: String(duration),
      locationId,
      quantity: String(qty),
      preferredInstructorId: preferred,
    });
    schoolRequest<Quote[]>("?" + query, { signal: controller.signal })
      .then((value) => {
        setQuotes(value);
        setInfoError("");
      })
      .catch((e) => {
        if (!controller.signal.aborted) {
          setInfoError(errorMessage(e));
          setQuotes([]);
        }
      });
    return () => controller.abort();
  }, [p, date, duration, locationId, qty, preferred]);
  function edit() {
    setQuotes(null);
    setQuote(null);
    setError("");
    setInfoError("");
    retryKey.current = "";
  }
  async function next(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    if (step === 1) {
      if (!course && !quote) {
        setError(t("selectTime"));
        return;
      }
      setPeople(
        Array.from(
          { length: qty },
          (_, i) => people[i] ?? emptyPerson(l, course?.minAge, course?.level),
        ),
      );
      setStep(2);
      return;
    }
    if (step === 2) {
      setStep(3);
      return;
    }
    setBusy(true);
    if (!retryKey.current) retryKey.current = crypto.randomUUID();
    try {
      const result = await checkout(
        {
          productId: p?.id,
          courseId: course?.id,
          date,
          start: course?.sessions[0].start ?? quote!.start,
          duration,
          locationId,
          participants: people,
          customer: contact,
          preferredInstructorId: preferred || null,
          checkout: mode,
          simulateFailure: fail,
        },
        retryKey.current,
      );
      const ch = new BroadcastChannel("piste-school");
      ch.postMessage("booking");
      ch.close();
      onConfirm(result.voucher);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog title={title} subtitle={t("steps", { step })} onClose={close} wide>
      <div className="booking-steps">
        {[t("step1"), t("step2"), t("step3")].map((s, n) => (
          <span key={s} className={cn(step >= n + 1 && "selected")}>
            <i>{step > n + 1 ? <Check size={13} /> : n + 1}</i>
            {s}
          </span>
        ))}
      </div>
      <form className="dialog-form checkout-form" onSubmit={next}>
        {step === 1 && (
          <>
            {course ? (
              <div className="notice">
                <CalendarDays size={18} />
                <div>
                  <strong>
                    {course.sessions
                      .map(
                        (s) =>
                          formatDay(s.date, undefined, l) +
                          " " +
                          clock(s.start),
                      )
                      .join(" · ")}
                  </strong>
                  <small>
                    {t("ages", { min: course.minAge, max: course.maxAge })} ·{" "}
                    {t(course.level)} ·{" "}
                    {t("remaining", { count: course.seats })}
                  </small>
                </div>
              </div>
            ) : (
              <>
                <div className="form-grid">
                  <Field label={t("date")}>
                    <input
                      type="date"
                      required
                      min={school.settings.demoDate}
                      value={date}
                      onChange={(e) => {
                        edit();
                        setDate(e.target.value);
                      }}
                    />
                  </Field>
                  <Field label={t("duration")}>
                    <select
                      value={duration}
                      onChange={(e) => {
                        edit();
                        setDuration(Number(e.target.value));
                      }}
                    >
                      {p?.durations.map((d) => (
                        <option key={d} value={d}>
                          {t("minute", { count: d })}
                        </option>
                      ))}
                    </select>
                  </Field>
                </div>
                <div className="date-strip" aria-label={t("date")}>
                  {Array.from({ length: 7 }, (_, n) =>
                    shiftDate(school.settings.demoDate, n),
                  ).map((d) => (
                    <button
                      type="button"
                      key={d}
                      className={d === date ? "selected" : ""}
                      onClick={() => {
                        if (d !== date) {
                          edit();
                          setDate(d);
                        }
                      }}
                    >
                      <span>{formatDay(d, { weekday: "short" }, l)}</span>
                      <strong>{formatDay(d, { day: "numeric" }, l)}</strong>
                    </button>
                  ))}
                </div>
                <div className="form-grid">
                  <Field label={t("meeting")}>
                    <select
                      value={locationId}
                      onChange={(e) => {
                        edit();
                        setLocation(e.target.value);
                        setPreferred("");
                      }}
                    >
                      {school.settings.locations.map((x) => (
                        <option key={x.id} value={x.id}>
                          {x.name}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label={t("prefer")}>
                    <select
                      value={preferred}
                      onChange={(e) => {
                        edit();
                        setPreferred(e.target.value);
                      }}
                    >
                      <option value="">{t("any")}</option>
                      {availableInstructors.map((i) => (
                        <option value={i.id} key={i.id}>
                          {i.name}
                        </option>
                      ))}
                    </select>
                  </Field>
                </div>
              </>
            )}
            <Field label={t("quantity")}>
              <select
                value={qty}
                onChange={(e) => {
                  edit();
                  setQty(Number(e.target.value));
                }}
              >
                {Array.from(
                  {
                    length: Math.min(
                      20,
                      course?.seats ?? p?.maxParticipants ?? 1,
                    ),
                  },
                  (_, n) => (
                    <option value={n + 1} key={n}>
                      {n + 1}
                    </option>
                  ),
                )}
              </select>
            </Field>
            {p && (
              <div>
                <h3>{t("availability")}</h3>
                {!quotes ? (
                  <p className="muted">{t("checking")}</p>
                ) : quotes.length === 0 ? (
                  <Empty title={infoError || t("noSlots")} />
                ) : (
                  <div className="time-grid">
                    {quotes.map((q) => (
                      <button
                        type="button"
                        key={q.start}
                        className={q.start === quote?.start ? "selected" : ""}
                        aria-pressed={q.start === quote?.start}
                        onClick={() => {
                          setQuote(q);
                          retryKey.current = "";
                        }}
                      >
                        {clock(q.start)}
                        {q.preferredAvailable && (
                          <Check size={13} aria-label={t("preferred")} />
                        )}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </>
        )}
        {step === 2 &&
          people.map((person, n) => (
            <fieldset key={n} className="person-fields">
              <legend>{t("participant", { number: n + 1 })}</legend>
              <div className="form-grid">
                <Field label={t("name")}>
                  <input
                    required
                    value={person.name}
                    onChange={(e) =>
                      setPeople(
                        people.map((p, i) =>
                          i === n ? { ...p, name: e.target.value } : p,
                        ),
                      )
                    }
                  />
                </Field>
                <Field label={t("age")}>
                  <input
                    required
                    type="number"
                    min={course?.minAge ?? 3}
                    max={course?.maxAge ?? 110}
                    value={person.age || ""}
                    onChange={(e) =>
                      setPeople(
                        people.map((p, i) =>
                          i === n ? { ...p, age: Number(e.target.value) } : p,
                        ),
                      )
                    }
                  />
                </Field>
                <Field label={t("level")}>
                  <select
                    value={person.level}
                    onChange={(e) =>
                      setPeople(
                        people.map((p, i) =>
                          i === n
                            ? { ...p, level: e.target.value as Person["level"] }
                            : p,
                        ),
                      )
                    }
                  >
                    {(course ? [course.level] : levels).map((v) => (
                      <option key={v} value={v}>
                        {t(v)}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label={t("preferredLanguage")}>
                  <select
                    value={person.language}
                    onChange={(e) =>
                      setPeople(
                        people.map((p, i) =>
                          i === n
                            ? { ...p, language: e.target.value as Language }
                            : p,
                        ),
                      )
                    }
                  >
                    {languages.map((x) => (
                      <option key={x} value={x}>
                        {languageNames[x]}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>
            </fieldset>
          ))}
        {step === 3 && (
          <>
            <h3>{t("buyer")}</h3>
            <div className="form-grid">
              <Field label={t("name")}>
                <input
                  required
                  autoComplete="name"
                  value={contact.name}
                  onChange={(e) =>
                    setContact({ ...contact, name: e.target.value })
                  }
                />
              </Field>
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
                  required
                  type="tel"
                  autoComplete="tel"
                  value={contact.phone}
                  onChange={(e) =>
                    setContact({ ...contact, phone: e.target.value })
                  }
                />
              </Field>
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
                      {languageNames[x]}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            <div className="checkout-summary">
              <h3>{t("summary")}</h3>
              <p>
                {formatDay(date, undefined, l)} ·{" "}
                {clock(course?.sessions[0].start ?? quote!.start)} ·{" "}
                {t("minute", { count: duration })}
              </p>
              <p>
                <MapPin size={16} /> {selectedLocation?.meetingPoint}
              </p>
              <div>
                <strong>{t("total")}</strong>
                <strong>{euro(total, l)}</strong>
              </div>
            </div>
            <div className="checkout-options">
              <label
                className={cn(
                  "payment-choice",
                  mode === "Deposit" && "selected",
                )}
              >
                <input
                  type="radio"
                  name="pay"
                  checked={mode === "Deposit"}
                  onChange={() => setMode("Deposit")}
                />
                <span>
                  {t("deposit", { percent: school.settings.deposit })}
                  <small>
                    {t("due")} ·{" "}
                    {euro(
                      total -
                        Math.max(
                          1,
                          Math.round((total * school.settings.deposit) / 100),
                        ),
                      l,
                    )}
                  </small>
                </span>
                <strong>
                  {euro(
                    Math.max(
                      1,
                      Math.round((total * school.settings.deposit) / 100),
                    ),
                    l,
                  )}
                </strong>
              </label>
              <label
                className={cn("payment-choice", mode === "Full" && "selected")}
              >
                <input
                  type="radio"
                  name="pay"
                  checked={mode === "Full"}
                  onChange={() => setMode("Full")}
                />
                <span>{t("fullPayment")}</span>
                <strong>{euro(total, l)}</strong>
              </label>
            </div>
            {school.demo && (
              <div className="simulation">
                <span>
                  <LockKeyhole size={15} />
                  {t("demoPayment")}
                </span>
                <select
                  aria-label={t("simulate")}
                  value={fail ? "fail" : "success"}
                  onChange={(e) => setFail(e.target.value === "fail")}
                >
                  <option value="success">{t("success")}</option>
                  <option value="fail">{t("failure")}</option>
                </select>
              </div>
            )}
          </>
        )}
        <ErrorText error={error} />
        <footer className="dialog-actions">
          {step > 1 ? (
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => {
                setError("");
                setStep(step - 1);
              }}
            >
              <ArrowLeft size={15} /> {t("back")}
            </Button>
          ) : (
            <div>
              <small>{t("total")}</small>
              <strong>{euro(total, l)}</strong>
            </div>
          )}
          <Button
            type="submit"
            disabled={busy || (!course && step === 1 && !quote)}
          >
            {step === 3
              ? busy
                ? t("paying")
                : t("pay", { amount: euro(dueNow, l) })
              : t("next")}{" "}
            <ArrowRight size={16} />
          </Button>
        </footer>
      </form>
    </Dialog>
  );
}
