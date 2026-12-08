"use client";
import { SalesPartners } from "./sales-partners";
import { SymbolMark } from "./instructor-marks";
import { SmsBroadcast } from "./sms-broadcast";
import { CustomerImport } from "./customer-import";
import { LanguagePicker, useUi } from "@/components/app-language";
import { useState, type FormEvent } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Euro, Percent, Wallet, Users, Plus, X } from "lucide-react";
import {
  active,
  clock,
  euro,
  minutes,
  season,
  sources,
  weekday,
  DEFAULT_LOOKBACK_DAYS,
  type Settings as SettingsData,
  type AddOnService,
  type InstructorSymbol,
  type SymbolIcon,
  symbolColors,
  symbolIcons,
  type ServiceCategory,
  serviceCategories,
  type Snapshot,
} from "@/lib/model";
import { assignments } from "@/lib/rules";
import { capacity, ops, revenueSeries } from "@/lib/metrics";
import { isAwaitingCheckout } from "@/lib/office-model";
import { errorMessage, type Mutate } from "@/lib/client";
import { Button, ErrorText, Field, labelOption } from "./ui";

function SmallMetric({
  name,
  value,
  icon: Icon,
}: {
  name: string;
  value: string | number;
  icon: typeof Euro;
}) {
  const { tr } = useUi();
  return (
    <article className="metric-card">
      <span className="tile-icon blue">
        <Icon size={18} />
      </span>
      <p>{tr(name)}</p>
      <strong>{value}</strong>
    </article>
  );
}
function breakdown(s: Snapshot, transactions: Snapshot["payments"]) {
  const group = new Set(
    s.reservations.filter((r) => r.courseId).map((r) => r.id),
  );
  const privateNet = transactions
    .filter((p) => !group.has(p.reservationId))
    .reduce((n, p) => n + p.cents, 0);
  const net = transactions.reduce((n, p) => n + p.cents, 0);
  return {
    net,
    privateNet,
    groupNet: net - privateNet,
  };
}
export function Analytics({ school }: { school: Snapshot }) {
  const { tr, language } = useUi();
  const [period, setPeriod] = useState(7);
  const all = school.reservations;
  const valid = all.filter(
    (r) => active(r) && !isAwaitingCheckout(school, r.id),
  );
  const d = ops(school);
  const course = capacity(school);
  const stats = breakdown(school, school.payments);
  const total = valid.reduce((n, r) => n + r.total, 0);
  const cancellation = all.length
    ? Math.round(
        (all.filter((r) => r.status === "Cancelled").length * 100) / all.length,
      )
    : 0;
  const sourceOf = new Map(all.map((r) => [r.id, r.source]));
  const channels = sources
    .map((name) => ({
      name,
      count: valid.filter((r) => r.source === name).length,
      revenue: school.payments
        .filter((p) => sourceOf.get(p.reservationId) === name)
        .reduce((n, p) => n + p.cents, 0),
    }))
    .sort((a, b) => b.count - a.count);
  const utilization = d.available
    .map((i) => {
      const shift = i.shifts.find(
        (s) => s.weekday === weekday(school.settings.demoDate),
      );
      const total = shift
        ? shift.end -
          shift.start -
          shift.breaks.reduce((n, b) => n + b.end - b.start, 0)
        : 0;
      const busy = assignments(school, i.id, school.settings.demoDate).reduce(
        (n, l) => n + l.duration,
        0,
      );
      return { name: i.name, total, busy };
    })
    .sort((a, b) => b.busy - a.busy);
  return (
    <>
      <header className="page-heading">
        <div>
          <h1>{tr("Analytics")}</h1>
          <p>
            {tr("Revenue, booking performance and instructor utilization.")}
          </p>
        </div>
        <select
          aria-label={tr("Reporting window")}
          value={period}
          onChange={(e) => setPeriod(Number(e.target.value))}
        >
          <option value={7}>{tr("Last 7 days")}</option>
          <option value={14}>{tr("Last 14 days")}</option>
          <option value={30}>{tr("Last 30 days")}</option>
        </select>
      </header>
      <div className="metrics-grid">
        <SmallMetric
          name="Average booking value"
          value={euro(
            valid.length ? Math.round(total / valid.length) : 0,
            language,
          )}
          icon={Euro}
        />
        <SmallMetric
          name="Group course occupancy"
          value={course.percent + "%"}
          icon={Users}
        />
        <SmallMetric
          name="Cancellation rate"
          value={cancellation + "%"}
          icon={Percent}
        />
        <SmallMetric
          name="Net payments received"
          value={euro(stats.net, language)}
          icon={Wallet}
        />
      </div>
      <div className="overview-panels">
        <section className="panel">
          <header className="panel-header">
            <div>
              <h2>{tr("Daily revenue")}</h2>
              <p>
                {tr("Current 7-day net revenue ·")}{" "}
                {euro(
                  revenueSeries(school, school.settings.demoDate, 7).reduce(
                    (n, d) => n + (d.private + d.group) * 100,
                    0,
                  ),
                  language,
                )}
              </p>
            </div>
          </header>
          <div className="chart-legend">
            <span>
              <i className="legend-blue" /> {tr("Private lessons")}
            </span>
            <span>
              <i className="legend-sky" /> {tr("Group courses")}
            </span>
          </div>
          <div className="chart">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={revenueSeries(
                  school,
                  school.settings.demoDate,
                  period,
                ).map((row) => ({ ...row, label: tr(row.label) }))}
              >
                <CartesianGrid vertical={false} stroke="#eaf0f6" />
                <XAxis
                  dataKey="short"
                  tick={{ fontSize: 11 }}
                  tickLine={false}
                  axisLine={false}
                />
                <YAxis
                  width={53}
                  tick={{ fontSize: 11 }}
                  tickLine={false}
                  axisLine={false}
                  tickFormatter={(v) => "€" + v}
                />
                <Tooltip formatter={(v) => euro(Number(v) * 100, language)} />
                <Bar
                  isAnimationActive={false}
                  dataKey="private"
                  stackId="a"
                  fill="#2871ed"
                  name={tr("Private lessons")}
                />
                <Bar
                  isAnimationActive={false}
                  dataKey="group"
                  stackId="a"
                  fill="#7cc2f8"
                  name={tr("Group courses")}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
        <section className="panel analytics-list">
          <header className="panel-header">
            <div>
              <h2>{tr("Booking channels")}</h2>
              <p>{tr("Season reservations and net revenue")}</p>
            </div>
          </header>
          {channels.map((x) => (
            <div className="mini-row" key={x.name}>
              <span>
                <strong>{x.name}</strong>
                <small>
                  {x.count} {tr("bookings")}
                </small>
              </span>
              <strong>{euro(x.revenue, language)}</strong>
            </div>
          ))}
        </section>
      </div>
      <div className="overview-panels equal">
        <section className="panel analytics-list">
          <header className="panel-header">
            <div>
              <h2>{tr("Instructor utilization")}</h2>
              <p>{tr("Scheduled teaching time vs. working hours")}</p>
            </div>
          </header>
          <div className="finance-instructors">
            {utilization.map((u) => (
              <div className="mini-row" key={u.name}>
                <span>{u.name}</span>
                <progress max={u.total || 1} value={u.busy} />
                <strong>
                  {u.total ? Math.round((u.busy / u.total) * 100) : 0}%
                </strong>
              </div>
            ))}
          </div>
        </section>
        <section className="panel analytics-list">
          <header className="panel-header">
            <div>
              <h2>{tr("Lesson performance")}</h2>
              <p>{tr("Active reservations and net revenue")}</p>
            </div>
          </header>
          <div className="mini-row">
            <span>
              {tr("Private lessons")}
              <small>
                {valid.filter((r) => !r.courseId).length} {tr("bookings")}
              </small>
            </span>
            <strong>{euro(stats.privateNet, language)}</strong>
          </div>
          <div className="mini-row">
            <span>
              {tr("Group courses")}
              <small>
                {valid.filter((r) => r.courseId).length} {tr("bookings")}
              </small>
            </span>
            <strong>{euro(stats.groupNet, language)}</strong>
          </div>
          <div className="mini-row">
            <span>{tr("Cancelled reservations")}</span>
            <strong>
              {all.filter((r) => r.status === "Cancelled").length}
            </strong>
          </div>
        </section>
      </div>
    </>
  );
}
export function Settings({
  school,
  mutate,
}: {
  school: Snapshot;
  mutate: Mutate;
}) {
  const { tr } = useUi();
  const s = school.settings;
  const [locations, setLocations] = useState(s.locations);
  const [roles, setRoles] = useState(s.roles);
  const [services, setServices] = useState<AddOnService[]>(s.services ?? []);
  const [symbols, setSymbols] = useState<InstructorSymbol[]>(s.symbols ?? []);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [importOpen, setImportOpen] = useState(false);
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const read = (key: string) => String(data.get(key) ?? "");
    setBusy(true);
    setError("");
    try {
      await mutate({
        type: "settings",
        settings: {
          name: read("name"),
          logoUrl: read("logo"),
          color: read("color"),
          email: read("email"),
          phone: read("phone"),
          open: minutes(read("open")),
          close: minutes(read("close")),
          deposit: s.deposit,
          onlineFeeCents: Math.round(Number(read("onlineFee")) * 100),
          legalName: read("legalName"),
          taxId: read("taxId"),
          fiscalAddress:
            read("fiscalStreet") ||
            read("fiscalZip") ||
            read("fiscalCity") ||
            read("fiscalProvince")
              ? {
                  street: read("fiscalStreet"),
                  zip: read("fiscalZip"),
                  city: read("fiscalCity"),
                  province: read("fiscalProvince"),
                }
              : undefined,
          weekendMarkup: Number(read("weekend")),
          cancellation: read("cancellation"),
          confirmation: read("confirmation") as SettingsData["confirmation"],
          storefrontTitle: read("title"),
          storefrontCopy: read("copy"),
          publicEnabled: !!data.get("publicEnabled"),
          autoAssign: !!data.get("autoAssign"),
          requireTaxCode: !!data.get("requireTaxCode"),
          skillCodes: [
            ...new Set(
              read("skillCodes")
                .split(",")
                .map((code) => code.trim())
                .filter(Boolean),
            ),
          ],
          travelMinutes: Number(read("travel")),
          requiredFields: data.getAll("required").map(String) as (
            "phone" | "address"
          )[],
          requirePrivacy: !!data.get("requirePrivacy"),
          absencePenaltyHours: Number(read("penalty")),
          seasonStart: read("seasonStart"),
          seasonEnd: read("seasonEnd"),
          planningLookbackDays: Number(read("lookback")),
          demoDate: school.demo ? read("demoDate") : s.demoDate,
          locations,
          roles,
          services: services.filter((item) => item.name.trim()),
          symbols: symbols.filter((item) => item.name.trim()),
          languages: s.languages,
        },
      });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <header className="page-heading">
        <div>
          <h1>{tr("School settings")}</h1>
          <p>
            {tr("Manage")} {s.name}
            {tr(", storefront branding and booking rules.")}
          </p>
        </div>
      </header>
      <SmsBroadcast school={school} />
      <SalesPartners school={school} mutate={mutate} />
      {importOpen && (
        <CustomerImport demo={school.demo} close={() => setImportOpen(false)} />
      )}
      <form className="settings-grid" onSubmit={save}>
        <section className="panel settings-panel">
          <div className="inline-heading">
            <h2>{tr("School identity")}</h2>
            <Button
              variant="outline"
              size="small"
              onClick={() => setImportOpen(true)}
            >
              {tr("Import customer CSV")}
            </Button>
          </div>
          <div className="form-grid">
            <Field label={tr("School name")}>
              <input name="name" required defaultValue={s.name} />
            </Field>
            <Field label={tr("Legal school name")}>
              <input name="legalName" defaultValue={s.legalName} />
            </Field>
            <Field label={tr("Tax / VAT ID")}>
              <input name="taxId" defaultValue={s.taxId} />
            </Field>
            <Field label={tr("Fiscal street address")}>
              <input
                name="fiscalStreet"
                maxLength={60}
                defaultValue={s.fiscalAddress?.street}
              />
            </Field>
            <Field label={tr("Postal code")}>
              <input
                name="fiscalZip"
                pattern="[0-9]{5}"
                defaultValue={s.fiscalAddress?.zip}
              />
            </Field>
            <Field label={tr("Municipality")}>
              <input
                name="fiscalCity"
                maxLength={60}
                defaultValue={s.fiscalAddress?.city}
              />
            </Field>
            <Field label={tr("Province (two letters)")}>
              <input
                name="fiscalProvince"
                pattern="[A-Za-z]{2}"
                defaultValue={s.fiscalAddress?.province}
              />
            </Field>
            <Field label={tr("Logo URL (HTTPS)")}>
              <input name="logo" type="url" defaultValue={s.logoUrl} />
            </Field>
            <Field label={tr("Contact email")}>
              <input
                name="email"
                required
                type="email"
                defaultValue={s.email}
              />
            </Field>
            <Field label={tr("Contact phone")}>
              <input name="phone" defaultValue={s.phone} />
            </Field>
            <Field label={tr("Brand color")}>
              <input name="color" type="color" defaultValue={s.color} />
            </Field>
          </div>
          <div className="settings-detail">
            <div>
              <strong>{tr("App language")}</strong>
            </div>
            <LanguagePicker />
          </div>
        </section>
        <section className="panel settings-panel">
          <h2>{tr("Booking and pricing")}</h2>
          <div className="form-grid">
            <label className="check">
              <input
                type="checkbox"
                name="required"
                value="phone"
                defaultChecked={s.requiredFields?.includes("phone")}
              />{" "}
              {tr("Desk must record a phone number")}
            </label>
            <label className="check">
              <input
                type="checkbox"
                name="required"
                value="address"
                defaultChecked={s.requiredFields?.includes("address")}
              />{" "}
              {tr("Desk must record the address")}
            </label>
            <label className="check">
              <input
                type="checkbox"
                name="requirePrivacy"
                defaultChecked={s.requirePrivacy}
              />{" "}
              {tr("Desk must record privacy consent")}
            </label>
            <Field label={tr("Travel between meeting areas (min)")}>
              <input
                name="travel"
                type="number"
                min="0"
                max="180"
                required
                defaultValue={s.travelMinutes ?? 30}
              />
            </Field>
            <Field label={tr("Turn-order points per absence")}>
              <input
                name="penalty"
                type="number"
                min="0"
                max="40"
                required
                defaultValue={s.absencePenaltyHours ?? 4}
              />
            </Field>
            <Field label={tr("Season starts")}>
              <input
                name="seasonStart"
                required
                type="date"
                defaultValue={season(s, s.demoDate).start}
              />
            </Field>
            <Field label={tr("Season ends")}>
              <input
                name="seasonEnd"
                required
                type="date"
                defaultValue={season(s, s.demoDate).end}
              />
            </Field>
            <Field label={tr("Planner look-back (days)")}>
              <input
                name="lookback"
                type="number"
                min="0"
                max="120"
                required
                defaultValue={s.planningLookbackDays ?? DEFAULT_LOOKBACK_DAYS}
              />
            </Field>
            <Field label={tr("Opening time")}>
              <input
                name="open"
                required
                type="time"
                defaultValue={clock(s.open)}
              />
            </Field>
            <Field label={tr("Closing time")}>
              <input
                name="close"
                required
                type="time"
                defaultValue={clock(s.close)}
              />
            </Field>
            <Field label={tr("Online booking fee (€)")}>
              <input
                name="onlineFee"
                type="number"
                min="0"
                max="15"
                step=".01"
                required
                defaultValue={(s.onlineFeeCents ?? 150) / 100}
              />
            </Field>
            <Field label={tr("Weekend price markup (%)")}>
              <input
                name="weekend"
                type="number"
                min={0}
                max={200}
                required
                defaultValue={s.weekendMarkup}
              />
            </Field>
            <Field label={tr("Online confirmation mode")} wide>
              <select name="confirmation" defaultValue={s.confirmation}>
                {["Confirm automatically", "Review online bookings"].map(
                  labelOption,
                )}
              </select>
            </Field>
            <label className="check">
              <input
                type="checkbox"
                name="autoAssign"
                defaultChecked={s.autoAssign}
              />
              {tr("Auto-assign new bookings")}
            </label>
            <label className="check">
              <input
                type="checkbox"
                name="requireTaxCode"
                defaultChecked={s.requireTaxCode !== false}
              />
              {tr("Require codice fiscale at booking")}
            </label>
            <Field label={tr("Instructor skill codes (comma separated)")} wide>
              <input
                name="skillCodes"
                defaultValue={s.skillCodes?.join(", ")}
                placeholder="ISO 1, ISO 2, ISO 3"
              />
            </Field>
            <Field label={tr("Cancellation policy")} wide>
              <textarea
                name="cancellation"
                rows={2}
                defaultValue={s.cancellation}
              />
            </Field>
          </div>
        </section>
        <section className="panel settings-panel">
          <div className="inline-heading">
            <h2>{tr("Locations & meeting points")}</h2>
            <Button
              variant="outline"
              size="small"
              onClick={() =>
                setLocations([
                  ...locations,
                  { id: crypto.randomUUID(), name: "", meetingPoint: "" },
                ])
              }
            >
              <Plus size={14} /> {tr("Add")}
            </Button>
          </div>
          {locations.map((l, i) => (
            <div className="settings-detail" key={l.id}>
              <div className="form-grid">
                <Field label={tr("Location")}>
                  <input
                    required
                    value={l.name}
                    onChange={(e) =>
                      setLocations(
                        locations.map((x, n) =>
                          i === n ? { ...x, name: e.target.value } : x,
                        ),
                      )
                    }
                  />
                </Field>
                <Field label={tr("Meeting point")}>
                  <input
                    required
                    value={l.meetingPoint}
                    onChange={(e) =>
                      setLocations(
                        locations.map((x, n) =>
                          i === n ? { ...x, meetingPoint: e.target.value } : x,
                        ),
                      )
                    }
                  />
                </Field>
              </div>
              <Button
                variant="ghost"
                size="icon"
                aria-label={tr("Remove location")}
                onClick={() =>
                  setLocations(locations.filter((_, n) => i !== n))
                }
                disabled={locations.length <= 1}
              >
                <X size={16} />
              </Button>
            </div>
          ))}
        </section>
        <section className="panel settings-panel">
          <h2>{tr("Storefront")}</h2>
          <Field label={tr("Hero title")}>
            <input name="title" required defaultValue={s.storefrontTitle} />
          </Field>
          <Field label={tr("Hero description")}>
            <textarea name="copy" rows={3} defaultValue={s.storefrontCopy} />
          </Field>
          <label className="check">
            <input
              name="publicEnabled"
              type="checkbox"
              defaultChecked={s.publicEnabled}
            />{" "}
            {tr("Accept online bookings")}
          </label>
          {school.demo && (
            <Field label={tr("Demonstration date")}>
              <input
                type="date"
                name="demoDate"
                required
                defaultValue={s.demoDate}
              />
            </Field>
          )}
        </section>
        <section className="panel settings-panel">
          <div className="inline-heading">
            <h2>{tr("Instructor symbols")}</h2>
            <Button
              variant="outline"
              size="small"
              disabled={symbols.length >= 20}
              onClick={() =>
                setSymbols([
                  ...symbols,
                  {
                    id: crypto.randomUUID(),
                    name: "",
                    icon: "Star",
                    color: "blue",
                  },
                ])
              }
            >
              <Plus size={15} /> {tr("Add symbol")}
            </Button>
          </div>
          <p className="muted">
            {tr(
              "Your own marks, shown next to instructors on the planner and their cards.",
            )}
          </p>
          {symbols.map((item, i) => {
            const update = (patch: Partial<InstructorSymbol>) =>
              setSymbols(
                symbols.map((x, n) => (n === i ? { ...x, ...patch } : x)),
              );
            return (
              <div className="symbol-setting" key={item.id}>
                <SymbolMark symbol={item} />
                <input
                  required
                  maxLength={40}
                  aria-label={tr("Meaning of the symbol")}
                  placeholder={tr("Meaning of the symbol")}
                  value={item.name}
                  onChange={(e) => update({ name: e.target.value })}
                />
                <select
                  aria-label={tr("Symbol")}
                  value={item.icon}
                  onChange={(e) =>
                    update({ icon: e.target.value as SymbolIcon })
                  }
                >
                  {symbolIcons.map(labelOption)}
                </select>
                {item.icon === "Letters" && (
                  <input
                    className="symbol-letters"
                    required
                    maxLength={2}
                    aria-label={tr("Letters shown")}
                    placeholder="H"
                    value={item.letters ?? ""}
                    onChange={(e) =>
                      update({ letters: e.target.value.toUpperCase() })
                    }
                  />
                )}
                <select
                  aria-label={tr("Colour")}
                  value={item.color}
                  onChange={(e) =>
                    update({
                      color: e.target.value as InstructorSymbol["color"],
                    })
                  }
                >
                  {symbolColors.map(labelOption)}
                </select>
                <Button
                  size="icon"
                  variant="ghost"
                  aria-label={tr("Remove symbol")}
                  onClick={() => setSymbols(symbols.filter((_, n) => n !== i))}
                >
                  <X size={16} />
                </Button>
              </div>
            );
          })}
        </section>
        <section className="panel settings-panel">
          <div className="inline-heading">
            <h2>{tr("Add-on services")}</h2>
            <Button
              variant="outline"
              size="small"
              onClick={() =>
                setServices([
                  ...services,
                  {
                    id: crypto.randomUUID(),
                    name: "",
                    category: "Rental",
                    price: 0,
                    provider: "",
                    active: true,
                  },
                ])
              }
            >
              <Plus size={15} /> {tr("Add service")}
            </Button>
          </div>
          <p className="muted">
            {tr(
              "Rental, transport and kindergarten sold at the desk are collected for their providers and kept in a separate register.",
            )}
          </p>
          {services.map((item, i) => {
            const update = (patch: Partial<AddOnService>) =>
              setServices(
                services.map((x, n) => (n === i ? { ...x, ...patch } : x)),
              );
            return (
              <div className="settings-detail" key={item.id}>
                <div className="form-grid">
                  <Field label={tr("Service")}>
                    <input
                      required
                      maxLength={160}
                      value={item.name}
                      onChange={(e) => update({ name: e.target.value })}
                    />
                  </Field>
                  <Field label={tr("Category")}>
                    <select
                      value={item.category}
                      onChange={(e) =>
                        update({
                          category: e.target.value as ServiceCategory,
                        })
                      }
                    >
                      {serviceCategories.map(labelOption)}
                    </select>
                  </Field>
                  <Field label={tr("Price (€)")}>
                    <input
                      type="number"
                      min="0"
                      step=".5"
                      value={item.price / 100}
                      onChange={(e) =>
                        update({
                          price: Math.round(Number(e.target.value) * 100),
                        })
                      }
                    />
                  </Field>
                  <Field label={tr("Provider")}>
                    <input
                      maxLength={120}
                      value={item.provider}
                      onChange={(e) => update({ provider: e.target.value })}
                    />
                  </Field>
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={item.active}
                      onChange={(e) => update({ active: e.target.checked })}
                    />{" "}
                    {tr("Offered at the desk")}
                  </label>
                </div>
                <Button
                  size="icon"
                  variant="ghost"
                  aria-label={tr("Remove service")}
                  onClick={() =>
                    setServices(services.filter((_, n) => n !== i))
                  }
                >
                  <X size={16} />
                </Button>
              </div>
            );
          })}
        </section>
        <section className="panel settings-panel">
          <div className="inline-heading">
            <h2>{tr("Workspace roles")}</h2>
            <Button
              variant="outline"
              size="small"
              onClick={() =>
                setRoles([...roles, { name: "", role: "Scheduler" }])
              }
            >
              <Plus size={15} /> {tr("Add role")}
            </Button>
          </div>
          <p className="muted">{tr("Demo role directory")}</p>
          {roles.map((r, i) => (
            <div className="settings-detail" key={i}>
              <div className="form-grid">
                <Field label={tr("Name")}>
                  <input
                    required
                    value={r.name}
                    onChange={(e) =>
                      setRoles(
                        roles.map((x, n) =>
                          i === n ? { ...x, name: e.target.value } : x,
                        ),
                      )
                    }
                  />
                </Field>
                <Field label={tr("Role")}>
                  <select
                    value={r.role}
                    onChange={(e) =>
                      setRoles(
                        roles.map((x, n) =>
                          i === n
                            ? { ...x, role: e.target.value as typeof r.role }
                            : x,
                        ),
                      )
                    }
                  >
                    {["Owner", "Scheduler", "Finance"].map(labelOption)}
                  </select>
                </Field>
              </div>
              <Button
                size="icon"
                variant="ghost"
                aria-label={tr("Remove role")}
                onClick={() => setRoles(roles.filter((_, n) => i !== n))}
              >
                <X size={16} />
              </Button>
            </div>
          ))}
        </section>
        <div className="settings-submit">
          <ErrorText error={error} />
          <Button type="submit" disabled={busy}>
            {busy ? tr("Saving…") : tr("Save school settings")}
          </Button>
        </div>
      </form>
    </>
  );
}
