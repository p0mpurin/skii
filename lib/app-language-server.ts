import "server-only";
import { cookies } from "next/headers";
import { isAppLanguage, languageCookie, translator } from "./app-language";

export async function appLanguagePreference() {
  const preferred = (await cookies()).get(languageCookie)?.value;
  return isAppLanguage(preferred) ? preferred : undefined;
}

export async function serverUi() {
  const language = (await appLanguagePreference()) ?? "en";
  return { language, tr: translator(language) };
}
