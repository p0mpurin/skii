import type { Language } from "./model";
import it from "./locales/it.json";
import de from "./locales/de.json";

export const languageCookie = "skioffice-ui";
export const appLanguages = {
  en: "English",
  it: "Italiano",
  de: "Deutsch",
} as const;

export function isAppLanguage(value?: string | null): value is Language {
  return value === "en" || value === "it" || value === "de";
}

const dictionaries: Record<Language, Record<string, string>> = {
  en: {},
  it,
  de,
};

const dynamicMessages = [
  [
    /^This lesson is for ages (?<min>\d+)–(?<max>\d+)\.$/,
    "This lesson is for ages {min}–{max}.",
  ],
  [
    /^(?<name>.+) does not teach (?<sport>ski|snowboard|ski mountaineering)\.$/,
    "{name} does not teach {sport}.",
  ],
  [
    /^(?<name>.+) does not work at this location\.$/,
    "{name} does not work at this location.",
  ],
  [
    /^(?<name>.+) does not speak the required language\.$/,
    "{name} does not speak the required language.",
  ],
  [
    /^(?<name>.+) is missing the (?<qualification>.+) qualification\.$/,
    "{name} is missing the {qualification} qualification.",
  ],
  [
    /^(?<name>.+) is outside working hours at (?<time>.+)\.$/,
    "{name} is outside working hours at {time}.",
  ],
  [
    /^(?<name>.+) has a scheduled break during this lesson\.$/,
    "{name} has a scheduled break during this lesson.",
  ],
  [
    /^(?<name>.+) is unavailable \((?<reason>.+)\)\.$/,
    "{name} is unavailable ({reason}).",
  ],
  [
    /^(?<name>.+) already has a lesson at (?<time>.+)\.$/,
    "{name} already has a lesson at {time}.",
  ],
] as const;

export function translator(language: Language) {
  const dictionary = dictionaries[language];
  const localText = (message: string) =>
    Object.hasOwn(dictionary, message) ? dictionary[message] : message;
  const substitute = (
    message: string,
    values: Record<string, string | number>,
  ) =>
    message.replace(/\{(\w+)\}/g, (placeholder, key: string) =>
      Object.hasOwn(values, key) ? String(values[key]) : placeholder,
    );
  return (
    message: string,
    values?: Record<string, string | number>,
  ): string => {
    const translated = localText(message);
    if (values) return substitute(translated, values);
    if (language === "en" || Object.hasOwn(dictionary, message))
      return translated;

    for (const [pattern, template] of dynamicMessages) {
      const groups = pattern.exec(message)?.groups;
      if (!groups) continue;
      if (groups.sport)
        groups.sport = localText(
          groups.sport[0].toUpperCase() + groups.sport.slice(1),
        );
      if (groups.qualification)
        groups.qualification = localText(groups.qualification);
      return substitute(localText(template), groups);
    }
    const validation = /^[\w.]+ — (.+)$/.exec(message);
    return validation && Object.hasOwn(dictionary, validation[1])
      ? localText(validation[1])
      : translated;
  };
}
