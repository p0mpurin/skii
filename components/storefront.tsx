"use client";
import { useCallback, useEffect, useState, type CSSProperties } from "react";
import { NextIntlClientProvider, useLocale, useTranslations } from "next-intl";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  ChevronRight,
  Clock3,
  MapPin,
  MountainSnow,
  Languages,
  ShoppingBag,
  Snowflake,
  Sparkles,
  Ticket,
  UserRound,
  Users,
} from "lucide-react";
import {
  clock,
  euro,
  formatDay,
  languageNames,
  languages,
  levels,
  type Language,
  type Person,
  type PublicSchool,
  type Voucher,
} from "@/lib/model";
import { channelRate } from "@/lib/rules";
import { errorMessage, fetchPublic } from "@/lib/client";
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
import { VoucherView } from "./booking";
import { BookingFlow, type CartItem } from "./store-booking";

/** A course banner colour: the discipline's family, varied per card. */
const bannerHue = (discipline: string, n: number) =>
  (discipline === "Snowboard"
    ? 265
    : discipline === "Ski mountaineering"
      ? 160
      : 205) +
  ((n * 23) % 50) -
  25;
/** Free Unsplash photos, hotlinked as the Unsplash licence asks. */
const unsplash = (id: string) =>
  "https://images.unsplash.com/photo-" +
  id +
  "?w=900&q=70&auto=format&fit=crop";
const stock = {
  kids: [
    "1788484606887-86a1179508ea",
    "1631779202803-7f1415c87a9d",
    "1711066444066-c7edf6ee7092",
  ],
  adults: ["1703080138499-f1f0dbc7da42"],
  snowboard: ["1646178058881-3b86f7f597de", "1711751129036-2224bb99621e"],
  touring: ["1762227048327-dee426934448"],
};
/** A different photo for every card that has none of its own. */
function cardPhotos(
  products: { id: string; discipline: string; imageUrl?: string }[],
  courses: {
    id: string;
    discipline: string;
    maxAge: number;
    imageUrl?: string;
  }[],
) {
  const used = new Set<string>();
  const take = (...pools: string[][]) => {
    const id = pools.flat().find((x) => !used.has(x));
    if (!id) return undefined;
    used.add(id);
    return unsplash(id);
  };
  const photos = new Map<string, string | undefined>();
  for (const p of products)
    photos.set(
      p.id,
      p.imageUrl ??
        (p.discipline === "Snowboard"
          ? take(stock.snowboard)
          : p.discipline === "Ski mountaineering"
            ? take(stock.touring)
            : "/ski-instructors.webp"),
    );
  for (const c of courses)
    photos.set(
      c.id,
      c.imageUrl ??
        (c.discipline === "Snowboard"
          ? take(stock.snowboard, stock.kids)
          : c.discipline === "Ski mountaineering"
            ? take(stock.touring, stock.adults)
            : c.maxAge <= 16
              ? take(stock.kids, stock.adults)
              : take(stock.adults, stock.kids)),
    );
  return photos;
}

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
  const [confirmation, setConfirmation] = useState<Voucher[] | null>(null);
  // The cart survives a reload, per booking partner.
  const cartKey = "skioffice-cart:" + (partner || "direct");
  const [cart, setCartState] = useState<CartItem[]>([]);
  useEffect(() => {
    const id = setTimeout(() => {
      try {
        const saved = JSON.parse(localStorage.getItem(cartKey) ?? "[]");
        if (Array.isArray(saved)) setCartState(saved);
      } catch {
        localStorage.removeItem(cartKey);
      }
    }, 0);
    return () => clearTimeout(id);
  }, [cartKey]);
  const setCart = (items: CartItem[]) => {
    setCartState(items);
    if (items.length) localStorage.setItem(cartKey, JSON.stringify(items));
    else localStorage.removeItem(cartKey);
  };
  const cartOpen = school?.checkoutMode !== "stripe" && cart.length > 0;
  const cartTotal = cart.reduce((sum, item) => sum + item.price, 0);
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
  // From the whole catalogue, so a card keeps its photo when filters change.
  const photos = cardPhotos(school?.products ?? [], school?.courses ?? []);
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
            {cartOpen && (
              <button
                type="button"
                className="store-cart"
                aria-label={tr("Cart ({count})", { count: cart.length })}
                onClick={() => select("cart")}
              >
                <ShoppingBag size={19} />
                <span>{cart.length}</span>
              </button>
            )}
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
          {school && (
            <ul className="store-facts">
              <li>
                <Users size={15} />
                {tr("{count} instructors", {
                  count: school.instructors.length,
                })}
              </li>
              <li>
                <Languages size={15} />
                {tr("Lessons in {count} languages", {
                  count: new Set(school.instructors.flatMap((i) => i.languages))
                    .size,
                })}
              </li>
              <li>
                <MapPin size={15} />
                {tr("{count} meeting points", {
                  count: school.settings.locations.length,
                })}
              </li>
            </ul>
          )}
          <Button asChild>
            <a href="#lessons">
              {t("browse")} <ArrowDown size={17} />
            </a>
          </Button>
        </div>
      </section>
      <section className="store-how" aria-label={tr("How booking works")}>
        <ol className="store-frame">
          {[
            [
              <MountainSnow size={20} key="a" />,
              tr("Choose a lesson"),
              tr("Private coaching or a small group course."),
            ],
            [
              <CalendarDays size={20} key="b" />,
              tr("Pick a day and time"),
              tr("Free times and prices, live."),
            ],
            [
              <Ticket size={20} key="c" />,
              tr("Pay and get your voucher"),
              tr("Confirmed at once, on your phone."),
            ],
          ].map(([icon, head, text], n) => (
            <li key={n}>
              <span className="store-how-icon">{icon}</span>
              <span>
                <strong>{head}</strong>
                <small>{text}</small>
              </span>
            </li>
          ))}
        </ol>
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
                <div
                  className="store-type"
                  role="radiogroup"
                  aria-label={t("lessonType")}
                >
                  {(
                    [
                      ["all", t("all"), <Sparkles size={16} key="a" />],
                      [
                        "private",
                        t("private"),
                        <UserRound size={16} key="p" />,
                      ],
                      ["group", t("group"), <Users size={16} key="g" />],
                    ] as const
                  ).map(([value, label, icon]) => (
                    <button
                      type="button"
                      role="radio"
                      aria-checked={lessonType === value}
                      key={value}
                      className={cn(lessonType === value && "on")}
                      onClick={() => setLessonType(value)}
                    >
                      {icon}
                      {label}
                    </button>
                  ))}
                </div>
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
                  <article
                    className={cn(
                      "catalog-card",
                      settings?.publicEnabled && "clickable",
                    )}
                    key={p.id}
                    onClick={(e) => {
                      if (
                        settings?.publicEnabled &&
                        !(e.target as HTMLElement).closest("button")
                      )
                        select(p.id);
                    }}
                  >
                    <div
                      aria-hidden
                      className="catalog-photo"
                      style={{
                        backgroundImage:
                          "url(" +
                          JSON.stringify(photos.get(p.id) ?? "/seceda.webp") +
                          ")",
                      }}
                    />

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
                        <small>{tr("From")}</small>
                        <strong>{euro(p.onlineRate ?? p.base, l)}</strong>
                        <small>{t("perHour")}</small>
                      </span>
                      <Button
                        size="small"
                        disabled={!settings?.publicEnabled}
                        onClick={() => select(p.id)}
                      >
                        {t("calendar")} <ChevronRight size={15} />
                      </Button>
                    </footer>
                  </article>
                ))}
                {courses.map((c, n) => (
                  <article
                    className={cn(
                      "catalog-card",
                      !!c.seats && settings?.publicEnabled && "clickable",
                    )}
                    key={c.id}
                    onClick={(e) => {
                      if (
                        c.seats &&
                        settings?.publicEnabled &&
                        !(e.target as HTMLElement).closest("button")
                      )
                        select(c.id);
                    }}
                  >
                    {photos.get(c.id) ? (
                      <div
                        aria-hidden
                        className="catalog-photo"
                        style={{
                          backgroundImage:
                            "url(" + JSON.stringify(photos.get(c.id)) + ")",
                        }}
                      />
                    ) : (
                      <div
                        aria-hidden
                        className="catalog-photo catalog-banner"
                        style={
                          {
                            "--hue": bannerHue(c.discipline, n),
                          } as CSSProperties
                        }
                      >
                        <span>
                          <strong>
                            {formatDay(
                              c.sessions[0].date,
                              { day: "numeric" },
                              l,
                            )}
                          </strong>
                          {formatDay(c.sessions[0].date, { month: "short" }, l)}
                        </span>
                        <em>{t(c.level)}</em>
                      </div>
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
                      <span
                        className={cn(c.seats > 0 && c.seats <= 3 && "few")}
                      >
                        {c.seats ? t("seats", { count: c.seats }) : t("full")}
                      </span>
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
                        variant={c.seats ? undefined : "outline"}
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
            <section id="meeting" className="store-section">
              <header className="store-section-heading">
                <div>
                  <div className="store-kicker">{t("meeting")}</div>
                  <h2>{tr("Where we meet")}</h2>
                  <p>
                    {tr(
                      "Your voucher names the meeting point. Arrive ten minutes early with your gear on.",
                    )}
                  </p>
                </div>
              </header>
              <div className="store-places">
                {school.settings.locations.map((place) => (
                  <a
                    key={place.id}
                    href={
                      "https://www.google.com/maps/search/?api=1&query=" +
                      encodeURIComponent(place.name + " " + place.meetingPoint)
                    }
                    target="_blank"
                    rel="noreferrer"
                  >
                    <span className="store-place-pin">
                      <MapPin size={19} />
                    </span>
                    <span>
                      <strong>{place.name}</strong>
                      <small>{place.meetingPoint}</small>
                    </span>
                    <ArrowRight size={16} />
                  </a>
                ))}
              </div>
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
        <BookingFlow
          key={selection}
          id={selection === "cart" ? "" : selection}
          cart={cartOpen ? cart : []}
          onCart={setCart}
          school={school}
          partner={partner}
          defaults={{
            age: Number(age) || undefined,
            level: skill || undefined,
            language: lessonLanguage || undefined,
          }}
          close={close}
          onPaid={(vouchers) => {
            setSelection("");
            setConfirmation(vouchers);
            void refresh();
          }}
        />
      )}
      {confirmation && (
        <Dialog
          title={t("confirmation")}
          subtitle={
            confirmation.length > 1
              ? tr("{count} lessons booked", { count: confirmation.length })
              : undefined
          }
          onClose={() => setConfirmation(null)}
          wide
        >
          <div className="dialog-form">
            {confirmation.map((voucher) => (
              <VoucherView
                key={voucher.id}
                value={voucher}
                name={settings?.name ?? "Scuola Sci Seceda"}
                onBack={() => setConfirmation(null)}
              />
            ))}
          </div>
        </Dialog>
      )}
      {cartOpen && !selection && !confirmation && (
        <div
          className="store-cartbar"
          role="region"
          aria-label={tr("Your cart")}
        >
          <ShoppingBag size={19} />
          <span>
            <strong>
              {cart.length === 1
                ? tr("1 lesson in your cart")
                : tr("{count} lessons in your cart", { count: cart.length })}
            </strong>
            <small>{euro(cartTotal, l)}</small>
          </span>
          <Button onClick={() => select("cart")}>
            {tr("Check out")} <ArrowRight size={15} />
          </Button>
        </div>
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
