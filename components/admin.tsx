"use client";
import { LanguagePicker, useUi } from "@/components/app-language";
import {
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent,
} from "react";
import Link from "next/link";
import {
  ArrowRight,
  ArrowUpRight,
  Bell,
  CalendarDays,
  ChartNoAxesCombined,
  Check,
  ChevronsUpDown,
  ClipboardList,
  Command,
  CreditCard,
  FlaskConical,
  Calculator,
  Gauge,
  Globe2,
  LayoutDashboard,
  Menu,
  MountainSnow,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  RotateCcw,
  Search,
  Settings as SettingsIcon,
  TriangleAlert,
  UserRound,
  Mail,
  Waypoints,
  Users,
  X,
} from "lucide-react";
import { CashDesk } from "./cash-desk";
import {
  active,
  formatDay,
  sources,
  statuses,
  type Mutation,
  type Snapshot,
} from "@/lib/model";
import {
  errorMessage,
  fetchAdmin,
  submitAdmin,
  type DashboardData,
} from "@/lib/client";
import { schedulingWarning } from "@/lib/rules";
import { Overview, ReservationTable } from "./overview";
import { BookingForm, ReservationDrawer, type Draft } from "./booking";
import { Planner } from "./planner";
import {
  Customers,
  CustomerEditor,
  Instructors,
  InstructorEditor,
} from "./people";
import { Courses, CourseEditor, ProductEditor } from "./courses";
import { Analytics, Settings } from "./reports";
import { FinanceCenter } from "./finance-center";
import { SignOut } from "./login";
import { isAwaitingCheckout, type Identity } from "@/lib/office-model";
import { EmailCenter } from "./email-center";
import { OfficeAbsenceReports } from "./office-absence-reports";
import {
  Avatar,
  Brand,
  Button,
  Dialog,
  Empty,
  ErrorText,
  Pager,
  Progress,
  Searchbox,
  cn,
  labelOption,
} from "./ui";
const nav = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "planner", label: "Planning", icon: CalendarDays },
  { id: "reservations", label: "Reservations", icon: ClipboardList },
  { id: "instructors", label: "Instructors", icon: UserRound },
  { id: "courses", label: "Courses", icon: MountainSnow },
  { id: "customers", label: "Customers", icon: Users },
  { id: "cash", label: "Cash desk", icon: Calculator },
  { id: "finance", label: "Finance", icon: CreditCard },
  { id: "analytics", label: "Analytics", icon: ChartNoAxesCombined },
  { id: "settings", label: "Settings", icon: SettingsIcon },
] as const;
type View = (typeof nav)[number]["id"];
type Modal =
  | { type: "booking"; draft: Draft }
  | { type: "reservation"; id: string; customerProfile?: boolean }
  | { type: "course"; id: string; showRoster?: boolean }
  | { type: "customer" | "instructor" | "product"; id: string }
  | { type: "reset"; scale?: "standard" | "stress" }
  | { type: "search" | "demo" | "activity" | "emails" };
const safeView = (view?: string | null): View =>
  nav.find((n) => n.id === view)?.id ?? "overview";
export function Admin({
  initialView,
  initialFilter,
  initialData,
  actor,
}: {
  initialView?: string;
  initialFilter?: string;
  initialData?: DashboardData;
  actor: Identity;
}) {
  const { tr, language } = useUi();
  const [data, setData] = useState(initialData);
  const [view, setView] = useState(safeView(initialView));
  const [filter, setFilter] = useState(initialFilter ?? "");
  const [modal, setModal] = useState<Modal | null>(null);
  const [collapsed, setCollapsed] = useState(false);
  const [mobile, setMobile] = useState(false);
  const [error, setError] = useState("");
  const [toast, setToast] = useState<{
    message: string;
    error: boolean;
  } | null>(null);
  const [plannerKey, setPlannerKey] = useState(0);
  const generation = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const requests = useRef<Promise<unknown>>(Promise.resolve());
  const customerProfileTrigger = useRef<HTMLButtonElement | null>(null);
  const school = data?.snapshot;
  const canManageAbsences =
    actor.role === "owner" || actor.role === "scheduler";
  const newAbsences = canManageAbsences
    ? (school?.office.instructorAbsenceReports?.filter(
        (item) => !item.acknowledgedAt,
      ).length ?? 0)
    : 0;
  // Must match the name the server records on payments for this person.
  const viewer = useMemo(
    () => ({
      name:
        actor.name?.trim() ||
        { owner: "Owner", scheduler: "Scheduler", finance: "Finance" }[
          actor.role as "owner" | "scheduler" | "finance"
        ] ||
        "Office",
      manager: actor.role === "owner" || actor.role === "finance",
    }),
    [actor.name, actor.role],
  );
  // Return focus to "Open customer profile" once the profile has closed,
  // however long the page behind it takes to redraw.
  useEffect(() => {
    if (modal?.type !== "reservation" || modal.customerProfile) return;
    customerProfileTrigger.current?.focus();
    customerProfileTrigger.current = null;
  }, [modal]);
  const staffName =
    actor.name ??
    (actor.role === "finance"
      ? tr("Finance")
      : actor.role === "scheduler"
        ? tr("Scheduler")
        : tr("School owner"));
  const notify = useCallback((message: string, isError = false) => {
    setToast({ message, error: isError });
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setToast(null), 4600);
  }, []);
  const refresh = useCallback(async () => {
    const version = generation.current;
    try {
      const result = await fetchAdmin();
      if (generation.current === version) {
        setData(result);
        setError("");
      }
    } catch (e) {
      setError(errorMessage(e));
    }
  }, []);
  useEffect(() => {
    const id = setInterval(() => {
      if (!document.hidden) void refresh();
    }, 10000);
    const start = setTimeout(refresh, 0);
    const channel = new BroadcastChannel("skioffice-school");
    channel.addEventListener("message", () => void refresh());
    window.addEventListener("focus", refresh);
    function pop() {
      const p = new URLSearchParams(location.search);
      setView(safeView(p.get("view")));
      setFilter(p.get("filter") ?? "");
    }
    window.addEventListener("popstate", pop);
    return () => {
      clearTimeout(start);
      clearInterval(id);
      channel.close();
      window.removeEventListener("focus", refresh);
      window.removeEventListener("popstate", pop);
    };
  }, [refresh]);
  const mutate = useCallback(
    (action: Mutation) => {
      const request = requests.current
        .catch(() => undefined)
        .then(async () => {
          generation.current++;
          const result = await submitAdmin(
            action,
            action.type === "booking" || action.type === "sale"
              ? crypto.randomUUID()
              : undefined,
          );
          generation.current++;
          setData((previous) => ({
            snapshot: result.snapshot,
            durability: previous?.durability ?? "local",
          }));
          notify(result.message);
          return result;
        });
      requests.current = request;
      return request;
    },
    [notify],
  );
  useEffect(() => {
    function keyboard(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setModal({ type: "search" });
      }
      const target = e.target as HTMLElement;
      if (
        e.defaultPrevented ||
        e.altKey ||
        e.metaKey ||
        e.ctrlKey ||
        /INPUT|TEXTAREA|SELECT/.test(target.tagName) ||
        target.isContentEditable ||
        modal
      )
        return;
      if (e.key.toLowerCase() === "n" && school) {
        e.preventDefault();
        setModal({ type: "booking", draft: {} });
      }
    }
    window.addEventListener("keydown", keyboard);
    return () => window.removeEventListener("keydown", keyboard);
  }, [modal, school]);
  const go = useCallback((next: View, f = "") => {
    setView(next);
    setFilter(f);
    setMobile(false);
    const path =
      next === "overview"
        ? "/"
        : "/?view=" + next + (f ? "&filter=" + encodeURIComponent(f) : "");
    if (location.pathname + location.search !== path)
      history.pushState(null, "", path);
    window.scrollTo(0, 0);
  }, []);
  function link(e: MouseEvent<HTMLAnchorElement>, id: View) {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    go(id);
  }
  const current = nav.find((n) => n.id === view)!;
  const close = () => setModal(null);
  const open = useCallback(
    (id: string) => setModal({ type: "reservation", id }),
    [],
  );
  const openCustomer = useCallback(
    (id: string) => setModal({ type: "customer", id }),
    [],
  );
  const openCourse = useCallback(
    (id: string) => setModal({ type: "course", id }),
    [],
  );
  const add = useCallback(
    (draft: Draft = {}) => setModal({ type: "booking", draft }),
    [],
  );
  const selected =
    modal?.type === "reservation"
      ? school?.reservations.find((x) => x.id === modal.id)
      : undefined;
  const fromBooking = modal?.type === "reservation" && modal.customerProfile;
  const customerId =
    modal?.type === "customer"
      ? modal.id
      : fromBooking
        ? selected?.customerId
        : undefined;
  // Checking every upcoming lesson is costly at scale: only redo it when the
  // school data changes, not on every click, toast or dialog.
  const statusNote = useMemo(
    () =>
      school?.reservations.filter(
        (r) =>
          r.date >= school.settings.demoDate &&
          active(r) &&
          r.status !== "Completed" &&
          schedulingWarning(school, r),
      ).length ?? 0,
    [school],
  );
  // The sidebar highlights the new view at once; the (possibly heavy) page
  // renders right after without blocking the click.
  const shownView = useDeferredValue(view);
  const content = useMemo(
    () =>
      school ? (
        <>
          {shownView === "overview" && (
            <Overview
              school={school}
              staffName={staffName}
              onPlanner={() => go("planner")}
              onReservations={() => go("reservations")}
              onNew={() => add()}
              onCustomer={() => openCustomer("new")}
              onPending={() => go("reservations", "attention")}
              onOpen={open}
            />
          )}
          {shownView === "planner" && (
            <Planner
              key={plannerKey}
              school={school}
              mutate={mutate}
              onNew={add}
              onOpen={open}
              onCourse={(id) =>
                setModal({ type: "course", id, showRoster: true })
              }
              notify={notify}
            />
          )}
          {shownView === "reservations" && (
            <Reservations
              key={filter}
              school={school}
              filter={filter}
              onOpen={open}
              onNew={() => add()}
              mutate={mutate}
              notify={notify}
            />
          )}
          {shownView === "instructors" && (
            <Instructors
              school={school}
              onOpen={(id) => setModal({ type: "instructor", id })}
              onNew={() => setModal({ type: "instructor", id: "new" })}
            />
          )}
          {shownView === "customers" && (
            <Customers
              school={school}
              onOpen={openCustomer}
              onNew={() => openCustomer("new")}
            />
          )}
          {shownView === "courses" && (
            <Courses
              school={school}
              onCourse={openCourse}
              onProduct={(id) => setModal({ type: "product", id })}
            />
          )}
          {shownView === "cash" && (
            <CashDesk
              school={school}
              mutate={mutate}
              onOpen={open}
              viewer={viewer}
            />
          )}
          {shownView === "finance" && actor.role !== "scheduler" && (
            <FinanceCenter
              school={school}
              mutate={mutate}
              onOpen={open}
              viewer={viewer}
            />
          )}
          {shownView === "finance" && actor.role === "scheduler" && (
            <Empty title={tr("Finance access is restricted")} />
          )}
          {shownView === "analytics" && <Analytics school={school} />}
          {shownView === "settings" && (
            <Settings school={school} mutate={mutate} />
          )}
        </>
      ) : null,
    [
      shownView,
      school,
      filter,
      plannerKey,
      staffName,
      actor.role,
      mutate,
      notify,
      go,
      add,
      open,
      openCustomer,
      openCourse,
      tr,
      viewer,
    ],
  );
  return (
    <div
      className={cn(
        "app-shell",
        collapsed && "collapsed",
        mobile && "mobile-open",
      )}
    >
      {mobile && (
        <button
          className="mobile-scrim"
          aria-label={tr("Close navigation")}
          onClick={() => setMobile(false)}
        />
      )}
      <aside className="sidebar">
        <div className="sidebar-brand">
          <Link
            href="/"
            onClick={(e) => link(e, "overview")}
            aria-label={tr("SkiOffice overview")}
          >
            <Brand />
          </Link>
          <Button
            size="icon"
            variant="ghost"
            className="collapse-toggle"
            aria-label={
              collapsed ? tr("Expand sidebar") : tr("Collapse sidebar")
            }
            onClick={() => setCollapsed(!collapsed)}
          >
            {collapsed ? (
              <PanelLeftOpen size={17} />
            ) : (
              <PanelLeftClose size={17} />
            )}
          </Button>
        </div>
        <button
          className="workspace"
          title={school?.settings.name ?? tr("School")}
          onClick={() => go("settings")}
        >
          <span className="workspace-icon">
            <MountainSnow size={19} />
          </span>
          <span className="workspace-label">
            <strong>{school?.settings.name ?? tr("Scuola Sci Seceda")}</strong>
            <small>{tr("Val Gardena, Italy")}</small>
          </span>
          <ChevronsUpDown size={14} />
        </button>
        <nav className="sidebar-nav" aria-label={tr("Main navigation")}>
          <p>{tr("WORKSPACE")}</p>
          {nav.slice(0, 6).map((n) => (
            <a
              key={n.id}
              href={n.id === "overview" ? "/" : "/?view=" + n.id}
              onClick={(e) => link(e, n.id)}
              className={view === n.id ? "selected" : ""}
              aria-current={view === n.id ? "page" : undefined}
              title={tr(n.label)}
            >
              <n.icon size={18} />
              <span>{tr(n.label)}</span>
              {n.id === "reservations" && statusNote > 0 && (
                <small>{statusNote}</small>
              )}
            </a>
          ))}
          <p>{tr("BUSINESS")}</p>
          {nav.slice(6).map((n) => (
            <a
              key={n.id}
              href={"/?view=" + n.id}
              onClick={(e) => link(e, n.id)}
              className={view === n.id ? "selected" : ""}
              aria-current={view === n.id ? "page" : undefined}
              title={tr(n.label)}
            >
              <n.icon size={18} />
              <span>{tr(n.label)}</span>
            </a>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <a href="/storefront" title={tr("Customer storefront")}>
            <Globe2 size={17} />
            <span>{tr("Customer storefront")}</span>
            <ArrowUpRight size={14} />
          </a>
          <Link href="/login?workspace=pilot" title="Ski Pilot">
            <Waypoints size={17} />
            <span>Ski Pilot</span>
            <ArrowUpRight size={14} />
          </Link>
          {school?.demo && (
            <button
              className="demo-sidebar"
              onClick={() => setModal({ type: "demo" })}
              title={tr("Demonstration mode")}
            >
              <FlaskConical size={16} />
              <span>{tr("Demo mode")}</span>
              <i />
            </button>
          )}
          <div className="admin-signout">
            <SignOut />
          </div>
          <button
            className="sidebar-profile"
            title={staffName}
            onClick={() => go("settings")}
          >
            <Avatar name={staffName} color={1} />
            <span>
              <strong>{staffName}</strong>
              <small>
                {actor.role === "owner"
                  ? tr("School administrator")
                  : tr(actor.role)}
              </small>
            </span>
            <ChevronsUpDown size={15} />
          </button>
        </div>
      </aside>
      <div className="app-body">
        <header className="topbar">
          <div className="breadcrumb">
            <Button
              variant="ghost"
              size="icon"
              className="menu-toggle"
              aria-label={tr("Open navigation")}
              onClick={() => setMobile(true)}
            >
              <Menu size={20} />
            </Button>
            <span>{tr("Workspace")}</span>
            <span className="breadcrumb-slash">/</span>
            <strong>{tr(current.label)}</strong>
          </div>
          <div className="topbar-actions">
            {view !== "settings" && <LanguagePicker />}
            <button
              className="global-search"
              onClick={() => setModal({ type: "search" })}
              aria-label={tr("Global search")}
            >
              <Search size={16} />
              <span>{tr("Search anything…")}</span>
              <kbd>
                <Command size={11} /> {tr("K")}
              </kbd>
            </button>
            <span className="topbar-divider" />
            <Button
              variant="ghost"
              size="icon"
              className="notification-button"
              aria-label={tr("Recent activity")}
              aria-describedby={
                newAbsences ? "office-new-absence-count" : undefined
              }
              onClick={() => setModal({ type: "activity" })}
            >
              <Bell size={19} />
              {newAbsences > 0 && (
                <>
                  <i aria-hidden />
                  <span id="office-new-absence-count" className="sr-only">
                    {tr(
                      newAbsences === 1
                        ? "1 new absence report"
                        : "{count} new absence reports",
                      { count: newAbsences },
                    )}
                  </span>
                </>
              )}
            </Button>
            <Button
              variant="ghost"
              size="icon"
              aria-label={tr("Email activity")}
              onClick={() => setModal({ type: "emails" })}
            >
              <Mail size={17} />
            </Button>
            <button
              className="top-avatar"
              aria-label={tr("School settings")}
              onClick={() => go("settings")}
            >
              <Avatar name={staffName} color={1} size="small" />
            </button>
          </div>
        </header>
        <main className="main-content" id="main">
          {!school ? (
            error ? (
              <div className="panel load-error">
                <ErrorText error={error} />
                <Button onClick={() => void refresh()}>{tr("Retry")}</Button>
                <Button asChild variant="outline">
                  <a href="/storefront">{tr("Open storefront")}</a>
                </Button>
              </div>
            ) : (
              <Progress />
            )
          ) : (
            <>{content}</>
          )}
        </main>
      </div>
      {school && modal?.type === "booking" && (
        <BookingForm
          school={school}
          draft={modal.draft}
          mutate={mutate}
          onClose={close}
          onSaved={open}
        />
      )}
      {school && selected && (
        <ReservationDrawer
          key={selected.id}
          school={school}
          r={selected}
          mutate={mutate}
          onClose={close}
          onCourse={openCourse}
          onCustomer={(trigger) => {
            customerProfileTrigger.current = trigger;
            setModal({
              type: "reservation",
              id: selected.id,
              customerProfile: true,
            });
          }}
        />
      )}
      {school && customerId && (
        <CustomerEditor
          key={customerId}
          school={school}
          customer={school.customers.find((x) => x.id === customerId)}
          mutate={mutate}
          onClose={fromBooking && selected ? () => open(selected.id) : close}
          onBooking={open}
        />
      )}
      {school && modal?.type === "instructor" && (
        <InstructorEditor
          key={modal.id}
          school={school}
          person={school.instructors.find((x) => x.id === modal.id)}
          mutate={mutate}
          onClose={close}
          onBooking={open}
        />
      )}
      {school && modal?.type === "course" && (
        <CourseEditor
          key={modal.id}
          school={school}
          course={school.courses.find((x) => x.id === modal.id)}
          mutate={mutate}
          onClose={close}
          onBooking={open}
          showRoster={modal.showRoster}
        />
      )}
      {school && modal?.type === "product" && (
        <ProductEditor
          key={modal.id}
          school={school}
          product={school.products.find((x) => x.id === modal.id)}
          mutate={mutate}
          onClose={close}
        />
      )}
      {modal?.type === "search" && (
        <GlobalSearch
          school={school}
          onClose={close}
          onNavigate={(next) => {
            close();
            go(next);
          }}
          onBooking={open}
          onCustomer={openCustomer}
          onInstructor={(id) => setModal({ type: "instructor", id })}
        />
      )}
      {school && modal?.type === "emails" && (
        <EmailCenter
          school={school}
          canSimulate={actor.role === "owner" && school.demo}
          onRefresh={refresh}
          onClose={close}
        />
      )}
      {school && modal?.type === "activity" && (
        <Dialog
          title={tr("Recent activity")}
          subtitle={tr("Reservations, scheduling and payments")}
          onClose={close}
          drawer
        >
          <div className="dialog-form">
            {canManageAbsences && (
              <OfficeAbsenceReports school={school} mutate={mutate} />
            )}
            {school.activity.length ? (
              school.activity.slice(0, 20).map((a) => (
                <button
                  className="mini-row"
                  key={a.id}
                  disabled={!a.reservationId}
                  onClick={() => a.reservationId && open(a.reservationId)}
                >
                  <span>
                    <strong>{tr(a.title)}</strong>
                    <small>{a.detail}</small>
                  </span>
                  <small>
                    {formatDay(a.at.slice(0, 10), undefined, language)}
                  </small>
                </button>
              ))
            ) : (
              <Empty />
            )}
          </div>
        </Dialog>
      )}
      {school?.demo && modal?.type === "demo" && (
        <Dialog
          title={tr("Demonstration mode")}
          subtitle={
            formatDay(
              school.settings.demoDate,
              {
                day: "numeric",
                month: "long",
                year: "numeric",
              },
              language,
            ) + " · Fictional school data"
          }
          onClose={close}
        >
          <div className="dialog-form">
            <div className="notice">
              <FlaskConical size={16} />
              <span>
                {school.customers.length} {tr("customers ·")}{" "}
                {school.instructors.length} {tr("instructors ·")}{" "}
                {school.reservations.length} {tr("reservations")}
              </span>
            </div>
            {data?.durability === "temporary" && (
              <p className="form-error">
                {tr(
                  "This deployment uses temporary demo storage. Connect PostgreSQL for durable shared changes.",
                )}
              </p>
            )}
            <Button asChild variant="outline">
              <a href="/storefront">
                <Globe2 size={16} /> {tr("Open customer storefront")}{" "}
                <ArrowUpRight size={15} />
              </a>
            </Button>
            <Button
              variant="outline"
              onClick={() => {
                setPlannerKey((k) => k + 1);
                close();
                go("planner");
              }}
            >
              <CalendarDays size={16} /> {tr("Jump to populated planner date")}
            </Button>
            <Button
              variant="outline"
              onClick={() => {
                close();
                go("reservations", "Pending");
              }}
            >
              <ClipboardList size={16} /> {tr("View pending reservations")}
            </Button>
            <p className="muted">
              {tr(
                "At storefront checkout, select payment success or failure to demonstrate either outcome.",
              )}
            </p>
            <Button
              variant="outline"
              onClick={() => setModal({ type: "reset", scale: "stress" })}
            >
              <Gauge size={16} />{" "}
              {tr("Load stress test: 150 instructors, 5,000 clients")}
            </Button>
            <Button
              variant="danger"
              onClick={() => setModal({ type: "reset" })}
            >
              <RotateCcw size={16} /> {tr("Reset demonstration data")}
            </Button>
          </div>
        </Dialog>
      )}
      {school?.demo && modal?.type === "reset" && (
        <Dialog
          title={
            modal.scale === "stress"
              ? tr("Load the stress-test school?")
              : tr("Reset demonstration data?")
          }
          subtitle={
            modal.scale === "stress"
              ? tr(
                  "This replaces the demo with 150 instructors, 5,000 clients and about 6,500 lessons around the demo date.",
                )
              : tr(
                  "This replaces any changes with the original fictional records.",
                )
          }
          onClose={close}
        >
          <div className="dialog-form">
            <Button
              variant="danger"
              onClick={async () => {
                try {
                  await mutate({ type: "reset", scale: modal.scale });
                  setPlannerKey((k) => k + 1);
                  close();
                  go("overview");
                } catch (e) {
                  notify(errorMessage(e), true);
                }
              }}
            >
              {modal.scale === "stress"
                ? tr("Load stress test")
                : tr("Reset demo")}
            </Button>
            <Button variant="ghost" onClick={close}>
              {tr("Keep current data")}
            </Button>
          </div>
        </Dialog>
      )}
      {toast && (
        <div
          className={cn("toast", toast.error && "toast-error")}
          role={toast.error ? "alert" : "status"}
        >
          {toast.error ? <TriangleAlert size={18} /> : <Check size={18} />}
          <span>{tr(toast.message)}</span>
          <Button
            variant="ghost"
            size="icon"
            aria-label={tr("Dismiss notification")}
            onClick={() => setToast(null)}
          >
            <X size={14} />
          </Button>
        </div>
      )}
    </div>
  );
}
function Reservations({
  school,
  filter,
  onOpen,
  onNew,
  mutate,
  notify,
}: {
  school: Snapshot;
  filter: string;
  onOpen: (id: string) => void;
  onNew: () => void;
  mutate: typeof submitAdmin;
  notify: (message: string, e?: boolean) => void;
}) {
  const { tr } = useUi();
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState(filter);
  const [source, setSource] = useState("");
  const [date, setDate] = useState("");
  const [page, setPage] = useState(0);
  const [busy, setBusy] = useState(false);
  const customers = useMemo(
    () => new Map(school.customers.map((c) => [c.id, c])),
    [school.customers],
  );
  const needle = query.toLowerCase();
  const rows = useMemo(
    () =>
      school.reservations
        .filter((r) => {
          if (
            (source && r.source !== source) ||
            (date && r.date !== date) ||
            (status && status !== "attention" && r.status !== status) ||
            isAwaitingCheckout(school, r.id)
          )
            return false;
          const c = customers.get(r.customerId);
          const match = [
            r.id,
            c?.name,
            c?.email,
            c?.taxCode,
            ...r.participants.map((p) => p.name),
          ]
            .join(" ")
            .toLowerCase()
            .includes(needle);
          return (
            match &&
            (!status ||
              (status === "attention"
                ? r.date >= school.settings.demoDate &&
                  !!schedulingWarning(school, r)
                : r.status === status)) &&
            (!source || r.source === source) &&
            (!date || r.date === date)
          );
        })
        .toSorted(
          (a, b) =>
            b.createdAt.localeCompare(a.createdAt) ||
            b.date.localeCompare(a.date),
        ),
    [school, customers, needle, status, source, date],
  );
  const current = Math.min(page, Math.max(0, Math.ceil(rows.length / 15) - 1));
  const pending = rows.filter(
    (r) =>
      !r.courseId &&
      !r.instructorId &&
      active(r) &&
      r.status !== "Completed" &&
      r.date >= school.settings.demoDate,
  );
  return (
    <>
      <header className="page-heading">
        <div>
          <h1>{tr("Reservations")}</h1>
          <p>
            {tr(
              "Track bookings, participants and payment status in one place.",
            )}
          </p>
        </div>
        <div className="heading-actions">
          {status === "attention" && (
            <Button
              variant="outline"
              disabled={busy || !pending.length}
              onClick={async () => {
                setBusy(true);
                try {
                  await mutate({ type: "bulk", ids: pending.map((r) => r.id) });
                } catch (e) {
                  notify(errorMessage(e), true);
                } finally {
                  setBusy(false);
                }
              }}
            >
              {tr("Assign unassigned")}
            </Button>
          )}
          <Button onClick={onNew}>
            <Plus size={17} /> {tr("New booking")}
          </Button>
        </div>
      </header>
      <section className="panel table-panel">
        <header className="panel-header">
          <div>
            <h2>
              {tr("All reservations")}{" "}
              <span className="count">{rows.length}</span>
            </h2>
            <p>
              {status === "attention"
                ? tr("Unassigned and affected reservations")
                : tr("Online and offline bookings")}
            </p>
          </div>
        </header>
        <div className="table-filters">
          <Searchbox
            value={query}
            onChange={(v) => {
              setQuery(v);
              setPage(0);
            }}
            placeholder={tr("Search name, ID or email…")}
          />
          <select
            aria-label={tr("Reservation status")}
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(0);
            }}
          >
            <option value="">{tr("All statuses")}</option>
            <option value="attention">{tr("Needs attention")}</option>
            {statuses.map(labelOption)}
          </select>
          <select
            aria-label={tr("Booking source")}
            value={source}
            onChange={(e) => {
              setSource(e.target.value);
              setPage(0);
            }}
          >
            <option value="">{tr("All sources")}</option>
            {sources.map(labelOption)}
          </select>
          <input
            type="date"
            aria-label={tr("Reservation date")}
            value={date}
            onChange={(e) => {
              setDate(e.target.value);
              setPage(0);
            }}
          />
        </div>
        <ReservationTable
          school={school}
          rows={rows.slice(current * 15, (current + 1) * 15)}
          showPayment={false}
          onOpen={onOpen}
        />
        <Pager
          page={current}
          count={rows.length}
          size={15}
          onChange={setPage}
        />
      </section>
    </>
  );
}
function GlobalSearch({
  school,
  onClose,
  onNavigate,
  onBooking,
  onCustomer,
  onInstructor,
}: {
  school?: Snapshot;
  onClose: () => void;
  onNavigate: (v: View) => void;
  onBooking: (id: string) => void;
  onCustomer: (id: string) => void;
  onInstructor: (id: string) => void;
}) {
  const { tr } = useUi();
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const results = [
    ...nav
      .filter((x) => !q || tr(x.label).toLowerCase().includes(q))
      .map((x) => ({
        key: x.id,
        name: tr(x.label),
        icon: x.icon,
        tag: "Page",
        act: () => onNavigate(x.id),
      })),
    ...(q
      ? (school?.customers
          .filter((x) => (x.name + " " + x.email).toLowerCase().includes(q))
          .slice(0, 5)
          .map((x) => ({
            key: x.id,
            name: x.name,
            tag: "Customer",
            icon: Users,
            act: () => onCustomer(x.id),
          })) ?? [])
      : []),
    ...(q
      ? (school?.instructors
          .filter((x) => x.name.toLowerCase().includes(q))
          .slice(0, 4)
          .map((x) => ({
            key: x.id,
            name: x.name,
            tag: "Instructor",
            icon: UserRound,
            act: () => onInstructor(x.id),
          })) ?? [])
      : []),
    ...(q
      ? (school?.reservations
          .filter(
            (x) =>
              !isAwaitingCheckout(school, x.id) &&
              (x.id + " " + x.participants.map((p) => p.name).join(" "))
                .toLowerCase()
                .includes(q),
          )
          .slice(0, 5)
          .map((x) => ({
            key: x.id,
            name: x.id + " · " + x.participants[0]?.name,
            tag: "Reservation",
            icon: ClipboardList,
            act: () => onBooking(x.id),
          })) ?? [])
      : []),
  ];
  return (
    <Dialog title={tr("Search workspace")} onClose={onClose}>
      <div className="dialog-form">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            results[0]?.act();
          }}
        >
          <Searchbox
            value={query}
            onChange={setQuery}
            placeholder={tr("Search pages, people and reservations…")}
          />
        </form>
        <div className="global-results">
          {results.length ? (
            results.map((r) => (
              <button key={r.key} onClick={r.act}>
                <r.icon size={17} />
                <strong>{r.name}</strong>
                <small>{tr(r.tag)}</small>
                <ArrowRight size={15} />
              </button>
            ))
          ) : (
            <Empty title={tr("No matching results")} />
          )}
        </div>
        <div className="keyboard-help">
          <kbd>{tr("Enter")}</kbd> {tr("Open first result")}{" "}
          <kbd>{tr("Esc")}</kbd> {tr("Close")} <kbd>{tr("N")}</kbd>{" "}
          {tr("New booking")}
        </div>
      </div>
    </Dialog>
  );
}
