"use client";

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { useRouter } from "next/navigation";
import { Globe2 } from "lucide-react";
import {
  appLanguages,
  isAppLanguage,
  languageCookie,
  translator,
} from "@/lib/app-language";
import type { Language } from "@/lib/model";

const AppLanguage = createContext<{
  language: Language;
  tr: ReturnType<typeof translator>;
  setLanguage: (language: Language) => void;
}>({
  language: "en",
  tr: translator("en"),
  setLanguage: () => {},
});

export function AppLanguageProvider({
  initialLanguage,
  children,
}: {
  initialLanguage?: Language;
  children: ReactNode;
}) {
  const [language, setLanguage] = useState<Language>(initialLanguage ?? "en");
  const router = useRouter();
  useEffect(() => {
    if (initialLanguage) {
      document.documentElement.lang = initialLanguage;
      return;
    }
    let saved: string | null;
    try {
      saved = localStorage.getItem("skioffice-language");
    } catch {
      return;
    }
    if (isAppLanguage(saved) && saved !== "en") {
      const previousLanguage = saved;
      queueMicrotask(() => {
        if (
          document.cookie
            .split("; ")
            .some((cookie) => cookie.startsWith(languageCookie + "="))
        )
          return;
        remember(previousLanguage);
        setLanguage(previousLanguage);
        router.refresh();
      });
    }
  }, [initialLanguage, router]);
  const value = useMemo(
    () => ({
      language,
      tr: translator(language),
      setLanguage(next: Language) {
        if (next === language) return;
        remember(next);
        setLanguage(next);
        router.refresh();
      },
    }),
    [language, router],
  );
  return <AppLanguage.Provider value={value}>{children}</AppLanguage.Provider>;
}

function remember(language: Language) {
  document.cookie =
    languageCookie +
    "=" +
    language +
    "; Path=/; Max-Age=31536000; SameSite=Lax" +
    (location.protocol === "https:" ? "; Secure" : "");
  document.documentElement.lang = language;
}

export function useUi() {
  return useContext(AppLanguage);
}

export function LanguagePicker({ className }: { className?: string }) {
  const { language, setLanguage, tr } = useUi();
  return (
    <label className={["app-language", className].filter(Boolean).join(" ")}>
      <Globe2 size={16} aria-hidden />
      <span className="sr-only">{tr("App language")}</span>
      <select
        value={language}
        onChange={(event) => {
          if (isAppLanguage(event.target.value))
            setLanguage(event.target.value);
        }}
      >
        {Object.entries(appLanguages).map(([value, label]) => (
          <option key={value} value={value} lang={value}>
            {label}
          </option>
        ))}
      </select>
    </label>
  );
}
