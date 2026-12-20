// The eight languages the design ships, in the design's order and with its own
// labels (design LANGS). Every page lives under /{lang}/, so this list is also
// the list of URL prefixes and of statically generated page sets.
export const LANGS = [
  ["th", "ไทย"],
  ["en", "English"],
  ["zh", "中文"],
  ["ko", "한국어"],
  ["ja", "日本語"],
  ["id", "Bahasa Indonesia"],
  ["es", "Español"],
  ["fr", "Français"],
] as const;

export type Lang = (typeof LANGS)[number][0];

export const LANG_CODES: readonly Lang[] = LANGS.map(([code]) => code);

// Fallback when neither a saved choice nor the browser's languages match
// (design detectLang returns 'en').
export const DEFAULT_LANG: Lang = "en";

// Same storage key as the design (`esapi.lang`), so a saved choice carries over.
export const LANG_KEY = "esapi.lang";

export const isLang = (value: string): value is Lang => (LANG_CODES as readonly string[]).includes(value);

// "/docs/" → "/th/docs/". Paths are written language-free ("/", "/docs/", ...)
// and get the prefix here, so no internal link can forget its language.
export const localePath = (lang: Lang, path: string) => `/${lang}${path}`;

// The same page in another language: swap the first path segment. Docs URLs are
// built from language-free ids and slugs, so every page exists in every language.
export const switchLangPath = (pathname: string, lang: Lang) => pathname.replace(/^\/[^/]+/, `/${lang}`);

// {x}/{n} placeholders in translated templates, same as the design's fmt().
// Templates stay plain strings (not functions) so copy objects can be passed
// from server pages to client components as props.
export const fmt = (s: string, o: Record<string, string | number>) =>
  s.replace(/\{(\w+)\}/g, (m, k: string) => (o[k] !== undefined ? String(o[k]) : m));
