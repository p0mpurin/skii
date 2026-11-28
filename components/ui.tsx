"use client";
import {
  cloneElement,
  isValidElement,
  useEffect,
  useId,
  useRef,
  type ButtonHTMLAttributes,
  type ReactNode,
} from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import { X, MountainSnow, Search, LoaderCircle, Inbox } from "lucide-react";
import { initials } from "@/lib/model";
export function cn(...values: ClassValue[]) {
  return twMerge(clsx(values));
}
const button = cva("button", {
  variants: {
    variant: {
      default: "primary",
      outline: "outline",
      ghost: "ghost",
      danger: "danger",
    },
    size: { default: "", small: "small", icon: "icon-button" },
  },
  defaultVariants: { variant: "default", size: "default" },
});
export function Button({
  className,
  variant,
  size,
  asChild,
  type = "button",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> &
  VariantProps<typeof button> & { asChild?: boolean }) {
  const Part = asChild ? Slot : "button";
  return (
    <Part
      className={cn(button({ variant, size }), className)}
      {...(!asChild ? { type } : {})}
      {...props}
    />
  );
}
export function Brand() {
  return (
    <span className="brand">
      <span className="brand-icon">
        <MountainSnow size={21} strokeWidth={2.2} />
      </span>
      <span>
        SkiOffice<span className="brand-dot">.</span>
      </span>
    </span>
  );
}
export function Avatar({
  name,
  color = 0,
  size = "normal",
}: {
  name: string;
  color?: number;
  size?: "normal" | "large" | "small";
}) {
  return (
    <span aria-hidden className={`avatar avatar-${color % 8} avatar-${size}`}>
      {initials(name)}
    </span>
  );
}
export function Badge({ value }: { value: string }) {
  const c: Record<string, string> = {
    Confirmed: "blue",
    Accepted: "green",
    Sent: "blue",
    Paid: "green",
    Failed: "red",
    Rejected: "red",
    Queued: "amber",
    Simulated: "violet",
    Completed: "green",
    "Fully paid": "green",
    "Deposit paid": "amber",
    Pending: "amber",
    Unpaid: "gray",
    Cancelled: "red",
    "No-show": "red",
    Refunded: "gray",
    "Partially refunded": "amber",
    Active: "green",
    Inactive: "gray",
    Full: "amber",
    Published: "green",
    Draft: "gray",
  };
  return (
    <span className={`badge ${c[value] ?? "gray"}`}>
      <i />
      {value}
    </span>
  );
}
export function Dialog({
  title,
  subtitle,
  children,
  onClose,
  drawer = false,
  wide = false,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
  onClose: () => void;
  drawer?: boolean;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => {
      dialog?.close();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      className={cn("dialog", drawer && "drawer", wide && "wide")}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && !drawer) onClose();
      }}
    >
      <div className="dialog-inner">
        <header className="dialog-header">
          <div>
            <h2>{title}</h2>
            {subtitle && <p>{subtitle}</p>}
          </div>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Close"
            onClick={onClose}
          >
            <X size={19} />
          </Button>
        </header>
        {children}
      </div>
    </dialog>
  );
}
export function Field({
  label,
  children,
  wide = false,
}: {
  label: string;
  children: ReactNode;
  wide?: boolean;
}) {
  const id = useId();
  const control = isValidElement<{ "aria-labelledby"?: string }>(children)
    ? cloneElement(children, { "aria-labelledby": id })
    : children;
  return (
    <label className={cn("field", wide && "field-wide")}>
      <span id={id}>{label}</span>
      {control}
    </label>
  );
}
export function Searchbox({
  value,
  onChange,
  placeholder = "Search…",
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
}) {
  return (
    <label className="searchbox">
      <Search size={16} />
      <input
        aria-label={placeholder}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}
export function Empty({
  title = "Nothing to show",
  children,
}: {
  title?: string;
  children?: ReactNode;
}) {
  return (
    <div className="empty">
      <Inbox size={23} />
      <strong>{title}</strong>
      {children && <span>{children}</span>}
    </div>
  );
}
export function Progress() {
  return (
    <div className="loading">
      <LoaderCircle className="spin" size={20} /> Loading school data…
    </div>
  );
}
export function ErrorText({ error }: { error: string }) {
  return error ? (
    <p className="form-error" role="alert">
      {error}
    </p>
  ) : null;
}
export function Pager({
  page,
  count,
  size,
  onChange,
}: {
  page: number;
  count: number;
  size: number;
  onChange: (p: number) => void;
}) {
  const end = Math.min((page + 1) * size, count);
  return (
    <footer className="pager">
      <span>
        {count ? Math.min(page * size + 1, count) : 0}–{end} of {count}
      </span>
      <div>
        <Button
          variant="outline"
          size="small"
          disabled={page === 0}
          onClick={() => onChange(page - 1)}
        >
          Previous
        </Button>
        <Button
          variant="outline"
          size="small"
          disabled={end >= count}
          onClick={() => onChange(page + 1)}
        >
          Next
        </Button>
      </div>
    </footer>
  );
}
export function exportFile(name: string, body: string, type: string) {
  const url = URL.createObjectURL(new Blob([body], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function labelOption(value: string) {
  return (
    <option key={value} value={value}>
      {value}
    </option>
  );
}
