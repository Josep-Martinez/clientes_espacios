import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  detectLanguage,
  errorMessage,
  formatDate as formatLocalizedDate,
  formatMoney as formatLocalizedMoney,
  formatNumber as formatLocalizedNumber,
  formatPercent as formatLocalizedPercent,
  LANGUAGE_STORAGE_KEY,
  LOCALES,
  resolveLanguage,
  translate,
  type LanguagePreference,
  type MessageKey,
  type UiLanguage,
} from "./core.ts";
export * from "./core.ts";

type I18nValue = {
  language: UiLanguage;
  preference: LanguagePreference;
  setPreference: (preference: LanguagePreference) => void;
  t: (key: MessageKey, values?: Record<string, string | number>) => string;
  formatDate: (
    value: string | Date,
    options?: Intl.DateTimeFormatOptions,
  ) => string;
  formatTime: (value: string | number | Date) => string;
  formatNumber: (value: number, options?: Intl.NumberFormatOptions) => string;
  formatPercent: (value: number, options?: Intl.NumberFormatOptions) => string;
  formatMoney: (cents: number) => string;
  errorMessage: (error: unknown, fallback?: MessageKey) => string;
};

const I18nContext = createContext<I18nValue | null>(null);

function browserLocales(): string[] {
  if (typeof navigator === "undefined") return [];
  return navigator.languages?.length
    ? [...navigator.languages]
    : [navigator.language];
}

function initialPreference(): LanguagePreference {
  if (typeof window === "undefined") return "auto";
  try {
    const stored = window.localStorage.getItem(LANGUAGE_STORAGE_KEY);
    return stored === "es" || stored === "en" || stored === "auto"
      ? stored
      : "auto";
  } catch {
    return "auto";
  }
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const [preference, setPreferenceState] = useState(initialPreference);
  const [detected, setDetected] = useState(() =>
    detectLanguage(browserLocales()),
  );
  const language = resolveLanguage(preference, [detected]);

  useEffect(() => {
    const updateDetected = () => setDetected(detectLanguage(browserLocales()));
    window.addEventListener("languagechange", updateDetected);
    return () => window.removeEventListener("languagechange", updateDetected);
  }, []);

  useEffect(() => {
    document.documentElement.lang = language;
    document.title = translate(language, "BuqFit · Bienestar y reservas");
    const description = document.querySelector<HTMLMetaElement>(
      'meta[name="description"]',
    );
    if (description)
      description.content = translate(
        language,
        "BuqFit conecta clientes, profesionales y espacios para reservar sesiones de bienestar.",
      );
  }, [language]);

  const setPreference = (next: LanguagePreference) => {
    setPreferenceState(next);
    try {
      window.localStorage.setItem(LANGUAGE_STORAGE_KEY, next);
    } catch {
      /* Storage can be disabled. */
    }
  };

  const value = useMemo<I18nValue>(() => {
    const t = (key: MessageKey, values?: Record<string, string | number>) =>
      translate(language, key, values);
    const formatDate = (
      value: string | Date,
      options: Intl.DateTimeFormatOptions = {},
    ) => formatLocalizedDate(language, value, options);
    const formatTime = (value: string | number | Date) => {
      if (typeof value === "number") {
        const hours = Math.floor(value / 60);
        const minutes = value % 60;
        return new Intl.DateTimeFormat(LOCALES[language], {
          hour: "2-digit",
          minute: "2-digit",
          hourCycle: "h23",
        }).format(new Date(2000, 0, 1, hours, minutes));
      }
      if (value instanceof Date)
        return new Intl.DateTimeFormat(LOCALES[language], {
          timeZone: "Europe/Madrid",
          hour: "2-digit",
          minute: "2-digit",
        }).format(value);
      const date = new Date(value);
      if (Number.isNaN(date.getTime())) return value.slice(0, 5);
      return new Intl.DateTimeFormat(LOCALES[language], {
        timeZone: "Europe/Madrid",
        hour: "2-digit",
        minute: "2-digit",
      }).format(date);
    };
    const formatNumber = (number: number, options?: Intl.NumberFormatOptions) =>
      formatLocalizedNumber(language, number, options);
    const formatPercent = (
      number: number,
      options?: Intl.NumberFormatOptions,
    ) => formatLocalizedPercent(language, number, options);
    const formatMoney = (cents: number) =>
      formatLocalizedMoney(language, cents);
    return {
      language,
      preference,
      setPreference,
      t,
      formatDate,
      formatTime,
      formatNumber,
      formatPercent,
      formatMoney,
      errorMessage: (error, fallback) =>
        errorMessage(error, language, fallback),
    };
  }, [language, preference]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nValue {
  const value = useContext(I18nContext);
  if (!value) throw new Error("useI18n must be used inside I18nProvider.");
  return value;
}
