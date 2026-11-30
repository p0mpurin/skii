"use client";
import {
  useCallback,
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
  LockKeyhole,
  MapPin,
  MountainSnow,
  Snowflake,
  Users,
} from "lucide-react";
import {
  clock,
  sexes,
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
  season,
} from "@/lib/model";
import { channelRate, price } from "@/lib/rules";
import { DEFAULT_ONLINE_FEE } from "@/lib/office-model";
import {
  checkout,
  errorMessage,
  fetchPublic,
  schoolRequest,
} from "@/lib/client";
import { messages } from "@/lib/messages";
import { LanguagePicker, useUi } from "./app-language";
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
import { emptyPerson, NameFields, TaxCodeField, VoucherView } from "./booking";

export function Storefront({ partner = "" }: { partner?: string }) {
  const [school, setSchool] = useState<PublicSchool>();
  const { language } = useUi();
  const [error, setError] = useState("");
  const refresh = useCallback(
    () =>
      fetchPublic(partner)
        .then((value) => {
          setSchool(value);
          setError("");
        })
        .catch((e) => {
          setSchool(undefined);
          setError(errorMessage(e));
        }),
    [partner],
  );
  useEffect(() => {
    const id = setTimeout(() => void refresh(), 0);
    return () => clearTimeout(id);
  }, [refresh]);
  return (
    <NextIntlClientProvider
      locale={language}
      messages={messages[language]}
      timeZone="Europe/Rome"
    >
      <Store
        school={school}
        error={error}
        refresh={refresh}
        partner={partner}
      />
    </NextIntlClientProvider>
  );
}
function Store({
  school,
  error,
  refresh,
  partner,
}: {
  school?: PublicSchool;
  partner: string;
  error: string;
  refresh: () => Promise<void>;
}) {
  const { tr } = useUi();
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
  const title =
    settings?.storefrontTitle === "Find your feet in the Dolomites."
      ? t("heading")
      : (settings?.storefrontTitle ?? t("heading"));
  const description =
    settings?.storefrontCopy ===
    "Private lessons and small group courses with local instructors in the heart of Val Gardena."
      ? t("intro")
      : (settings?.storefrontCopy ?? t("intro"));
  const [lessonType, setLessonType] = useState("all");
  const [age, setAge] = useState("");
  const [skill, setSkill] = useState<Person["level"] | "">("");
  const [lessonLanguage, setLessonLanguage] = useState<Language | "">("");
  const products =
    lessonType === "group"
      ? []
      : (school?.products.filter(
          (p) =>
            (filter === "All" || filter === p.discipline) &&
            (!age ||
              (Number(age) >= (p.minAge ?? 3) &&
                Number(age) <= (p.maxAge ?? 110))),
        ) ?? []);
  const courses =
    lessonType === "private"
      ? []
      : (school?.courses.filter(
          (c) =>
            (filter === "All" || filter === c.discipline) &&
            (!age || (Number(age) >= c.minAge && Number(age) <= c.maxAge)) &&
            (!skill || skill === c.level) &&
            (!lessonLanguage || lessonLanguage === c.language),
        ) ?? []);
  return (
    <div
      className="store"
      lang={l}
      style={{ "--accent": settings?.color ?? "#1765e9" } as CSSProperties}
    >
      <header className="store-header">
        <div className="store-frame store-header-inner">
          <a
            href={
              partner
                ? "/storefront?partner=" + encodeURIComponent(partner)
                : "/storefront"
            }
            className="store-logo"
          >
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
            <Link href="/bookings">{tr("My bookings")}</Link>
          </nav>
          <div className="store-header-actions">
            <LanguagePicker />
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
          src="/dolomites-groomer.webp"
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
                    ["Ski mountaineering", "mountaineering"],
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
              <div className="store-lesson-filters" aria-label={t("find")}>
                <Field label={t("lessonType")}>
                  <select
                    value={lessonType}
                    onChange={(e) => setLessonType(e.target.value)}
                  >
                    <option value="all">{t("all")}</option>
                    <option value="private">{t("private")}</option>
                    <option value="group">{t("group")}</option>
                  </select>
                </Field>
                <Field label={t("age")}>
                  <input
                    type="number"
                    inputMode="numeric"
                    min="3"
                    max="110"
                    placeholder={t("anyAge")}
                    value={age}
                    onChange={(e) => setAge(e.target.value)}
                  />
                </Field>
                <Field label={t("level")}>
                  <select
                    value={skill}
                    onChange={(e) =>
                      setSkill(e.target.value as Person["level"] | "")
                    }
                  >
                    <option value="">{t("allLevels")}</option>
                    {levels.map((level) => (
                      <option value={level} key={level}>
                        {t(level)}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label={t("preferredLanguage")}>
                  <select
                    value={lessonLanguage}
                    onChange={(e) =>
                      setLessonLanguage(e.target.value as Language | "")
                    }
                  >
                    <option value="">{t("anyLanguage")}</option>
                    {languages.map((l) => (
                      <option key={l} value={l}>
                        {tr(languageNames[l])}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>
              {!products.length && !courses.length && (
                <Empty title={t("noLessons")}>{t("tryFilter")}</Empty>
              )}
              <div className="catalog-grid">
                {products.map((p) => (
                  <article className="catalog-card" key={p.id}>
                    {p.imageUrl && (
                      <div
                        aria-hidden
                        className="catalog-photo"
                        style={{
                          backgroundImage:
                            "url(" + JSON.stringify(p.imageUrl) + ")",
                        }}
                      />
                    )}

                    <span className="tile-icon blue">
                      {p.discipline !== "Snowboard" ? (
                        <MountainSnow size={22} />
                      ) : (
                        <Snowflake size={21} />
                      )}
                    </span>
                    <small className="catalog-type">{t("privateType")}</small>
                    <h3>{tr(p.name)}</h3>
                    <p>
                      <Users size={16} />{" "}
                      {t("guests", { count: p.maxParticipants })}
                    </p>
                    <p>
                      <Clock3 size={16} />{" "}
                      {t("minute", { count: p.durations[0] })} –{" "}
                      {t("minute", { count: p.durations.at(-1)! })}
                      {(p.packageDays ?? 1) > 1 &&
                        " · " +
                          tr("{count} consecutive days", {
                            count: p.packageDays!,
                          })}
                    </p>
                    <footer>
                      <span>
                        <strong>{euro(p.onlineRate ?? p.base, l)}</strong>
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
                    {c.imageUrl && (
                      <div
                        aria-hidden
                        className="catalog-photo"
                        style={{
                          backgroundImage:
                            "url(" + JSON.stringify(c.imageUrl) + ")",
                        }}
                      />
                    )}

                    <span className="tile-icon green">
                      <Users size={22} />
                    </span>
                    <small className="catalog-type">{t("groupType")}</small>
                    <h3>{tr(c.name)}</h3>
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
                        <strong>
                          {euro(
                            channelRate(
                              c,
                              c.price,
                              "Online storefront",
                              c.sessions[0].date,
                            ),
                            l,
                          )}
                        </strong>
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
                          .map((d) =>
                            t(
                              d === "Ski"
                                ? "ski"
                                : d === "Snowboard"
                                  ? "snow"
                                  : "mountaineering",
                            ),
                          )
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
            <Link href="/bookings">{tr("My bookings")}</Link>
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
          partner={partner}
          defaults={{
            age: Number(age) || undefined,
            level: skill || undefined,
            language: lessonLanguage || undefined,
          }}
          title={tr(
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
  partner,
  title,
  close,
  onConfirm,
  defaults,
}: {
  id: string;
  school: PublicSchool;
  partner: string;
  title: string;
  close: () => void;
  onConfirm: (v: Voucher) => void;
  defaults: { age?: number; level?: Person["level"]; language?: Language };
}) {
  const { tr } = useUi();
  const t = useTranslations();
  const l = useLocale() as Language;
  const p = school.products.find((p) => p.id === id);
  const course = school.courses.find((c) => c.id === id);
  const [step, setStep] = useState(1);
  const minAge = course?.minAge ?? p?.minAge ?? 3;
  const maxAge = course?.maxAge ?? p?.maxAge ?? 110;
  const initialAge =
    defaults.age ?? course?.minAge ?? Math.min(maxAge, Math.max(minAge, 30));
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
    emptyPerson(
      defaults.language ?? l,
      initialAge,
      course?.level ?? defaults.level,
    ),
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
    ? channelRate(
        course,
        course.price,
        "Online storefront",
        course.sessions[0].date,
      ) * qty
    : (quote?.price ??
      (p
        ? price(p, duration, qty, date, school.settings, "Online storefront")
        : 0));
  const fee = school.settings.onlineFeeCents ?? DEFAULT_ONLINE_FEE;
  const dueNow = total + fee;
  useEffect(() => {
    if (!p || !date || step !== 1) return;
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
          (_, i) =>
            people[i] ??
            emptyPerson(
              defaults.language ?? l,
              initialAge,
              course?.level ?? defaults.level,
            ),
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
          smsOptIn,
          partnerId: partner || undefined,
          preferredInstructorId: preferred || null,
          checkout: "Full",
          simulateFailure: fail,
        },
        retryKey.current,
      );
      if (result.redirectUrl) {
        location.assign(result.redirectUrl);
        return;
      }
      if (!result.voucher)
        throw new Error("Booking confirmation is unavailable.");
      const ch = new BroadcastChannel("skioffice-school");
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
                      min={
                        season(school.settings, school.settings.demoDate)
                          .start > school.settings.demoDate
                          ? season(school.settings, school.settings.demoDate)
                              .start
                          : school.settings.demoDate
                      }
                      max={
                        season(school.settings, school.settings.demoDate).end
                      }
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
                <NameFields
                  person={person}
                  firstLabel={t("firstName")}
                  lastLabel={t("lastName")}
                  onChange={(name) =>
                    setPeople(
                      people.map((p, i) => (i === n ? { ...p, ...name } : p)),
                    )
                  }
                />
                <Field label={t("sex")}>
                  <select
                    value={person.sex ?? "Not specified"}
                    onChange={(event) =>
                      setPeople(
                        people.map((p, i) =>
                          i === n
                            ? { ...p, sex: event.target.value as Person["sex"] }
                            : p,
                        ),
                      )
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
                <Field label={t("age")}>
                  <input
                    required
                    type="number"
                    min={minAge}
                    max={maxAge}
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
                        {tr(languageNames[x])}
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
              <NameFields
                person={contact}
                firstLabel={t("firstName")}
                lastLabel={t("lastName")}
                onChange={(name) => setContact({ ...contact, ...name })}
              />
              <label className="check">
                <input
                  type="checkbox"
                  checked={smsOptIn}
                  onChange={(event) => setSmsOptIn(event.target.checked)}
                />
                {tr("Send me SMS updates about this booking")}
              </label>
              <TaxCodeField
                value={contact.taxCode}
                required={school.settings.requireTaxCode}
                onChange={(taxCode) => setContact({ ...contact, taxCode })}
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
                <span>{t("lessonPrice")}</span>
                <strong>{euro(total, l)}</strong>
              </div>
              {fee > 0 && (
                <div>
                  <span>{t("serviceFee")}</span>
                  <strong>{euro(fee, l)}</strong>
                </div>
              )}
              <div>
                <strong>{t("payToday")}</strong>
                <strong>{euro(dueNow, l)}</strong>
              </div>
            </div>
            {school.checkoutMode === "stripe" && (
              <div className="notice">
                <LockKeyhole size={16} />
                {t("stripePayment")}
              </div>
            )}
            {school.checkoutMode !== "stripe" && school.demo && (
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
