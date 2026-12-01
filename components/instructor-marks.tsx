"use client";
import {
  Accessibility,
  Award,
  Baby,
  Camera,
  Cross,
  GraduationCap,
  Medal,
  Moon,
  PersonStanding,
  Flag,
  Heart,
  Mountain,
  Shield,
  Snowflake,
  Star,
} from "lucide-react";
import { useUi } from "@/components/app-language";
import {
  spokenLanguageNames,
  type InstructorSymbol,
  type SpokenLanguage,
  type SymbolIcon,
} from "@/lib/model";

const icons: Record<SymbolIcon, typeof Star> = {
  Star,
  Child: Baby,
  Award,
  Mountain,
  Heart,
  Shield,
  Snowflake,
  Flag,
  "Adaptive skiing": Accessibility,
  Skier: PersonStanding,
  "First aid": Cross,
  Medal,
  Teacher: GraduationCap,
  Photo: Camera,
  Night: Moon,
  Letters: Star,
};

/*
 * Small drawn flags: Windows has no flag emoji, so these are SVG.
 * English is shown with the British flag.
 */
function FlagArt({ language }: { language: SpokenLanguage }) {
  if (language === "fr")
    return (
      <>
        <rect width="6" height="12" fill="#0055a4" />
        <rect x="6" width="6" height="12" fill="#fff" />
        <rect x="12" width="6" height="12" fill="#ef4135" />
      </>
    );
  if (language === "es")
    return (
      <>
        <rect width="18" height="12" fill="#aa151b" />
        <rect y="3" width="18" height="6" fill="#f1bf00" />
      </>
    );
  if (language === "ru")
    return (
      <>
        <rect width="18" height="4" fill="#fff" />
        <rect y="4" width="18" height="4" fill="#0039a6" />
        <rect y="8" width="18" height="4" fill="#d52b1e" />
      </>
    );
  if (language === "pl")
    return (
      <>
        <rect width="18" height="6" fill="#fff" />
        <rect y="6" width="18" height="6" fill="#dc143c" />
      </>
    );
  if (language === "it")
    return (
      <>
        <rect width="6" height="12" fill="#009246" />
        <rect x="6" width="6" height="12" fill="#fff" />
        <rect x="12" width="6" height="12" fill="#ce2b37" />
      </>
    );
  if (language === "de")
    return (
      <>
        <rect width="18" height="4" fill="#111" />
        <rect y="4" width="18" height="4" fill="#d00" />
        <rect y="8" width="18" height="4" fill="#ffce00" />
      </>
    );
  return (
    <>
      <rect width="18" height="12" fill="#012169" />
      <path d="M0 0 18 12M18 0 0 12" stroke="#fff" strokeWidth="2.6" />
      <path d="M0 0 18 12M18 0 0 12" stroke="#c8102e" strokeWidth="1" />
      <path d="M9 0v12M0 6h18" stroke="#fff" strokeWidth="4" />
      <path d="M9 0v12M0 6h18" stroke="#c8102e" strokeWidth="2.2" />
    </>
  );
}

export function LanguageFlag({ language }: { language: SpokenLanguage }) {
  const { tr } = useUi();
  const name = tr(spokenLanguageNames[language]);
  return (
    <svg
      className="language-flag"
      viewBox="0 0 18 12"
      role="img"
      aria-label={name}
    >
      <title>{name}</title>
      <FlagArt language={language} />
    </svg>
  );
}

export function LanguageFlags({ languages }: { languages: SpokenLanguage[] }) {
  return (
    <span className="language-flags">
      {languages.map((language) => (
        <LanguageFlag key={language} language={language} />
      ))}
    </span>
  );
}

export function SymbolMark({ symbol }: { symbol: InstructorSymbol }) {
  const Icon = icons[symbol.icon] ?? Star;
  return (
    <span
      className={"symbol-mark symbol-" + symbol.color}
      role="img"
      aria-label={symbol.name}
      title={symbol.name}
    >
      {symbol.icon === "Letters" ? (
        <b aria-hidden>{symbol.letters || "?"}</b>
      ) : (
        <Icon size={11} aria-hidden />
      )}
    </span>
  );
}

/** The school symbols assigned to one instructor; removed ones are skipped. */
export function SymbolMarks({
  symbols,
  assigned,
}: {
  symbols: InstructorSymbol[] | undefined;
  assigned: string[] | undefined;
}) {
  const mine = (symbols ?? []).filter((s) => assigned?.includes(s.id));
  if (!mine.length) return null;
  return (
    <span className="symbol-marks">
      {mine.map((symbol) => (
        <SymbolMark key={symbol.id} symbol={symbol} />
      ))}
    </span>
  );
}
