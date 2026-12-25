import { getRequestConfig } from "next-intl/server";

const SUPPORTED_LOCALES = ["zh-CN", "en-US"] as const;
type SupportedLocale = (typeof SUPPORTED_LOCALES)[number];

function resolveLocale(value: string | undefined): SupportedLocale {
  if (value && SUPPORTED_LOCALES.includes(value as SupportedLocale)) {
    return value as SupportedLocale;
  }
  return "zh-CN";
}

export default getRequestConfig(async () => {
  const locale = resolveLocale(process.env.DEFAULT_LOCALE);
  const messages = (await import(`../../messages/${locale}.json`)).default;

  return {
    locale,
    messages,
  };
});
