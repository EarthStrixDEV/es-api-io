import {
  IBM_Plex_Mono,
  IBM_Plex_Sans,
  IBM_Plex_Sans_Thai,
  Noto_Sans_JP,
  Noto_Sans_KR,
  Noto_Sans_SC,
} from "next/font/google";

// The design's font stacks: IBM Plex Sans for Latin, Plex Sans Thai for Thai,
// Plex Mono for code, and Noto Sans SC / JP / KR placed first on zh / ja / ko
// pages (design FONTS). next/font downloads them at build time, so the static
// export serves the fonts itself (no request to Google at runtime).
// globals.css picks the stack per <html lang>; these only declare the families.
const plexSans = IBM_Plex_Sans({
  variable: "--font-plex-sans",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});
const plexThai = IBM_Plex_Sans_Thai({
  variable: "--font-plex-thai",
  subsets: ["thai"],
  weight: ["400", "500", "600", "700"],
});
const plexMono = IBM_Plex_Mono({
  variable: "--font-plex-mono",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
});

// CJK families come from Google as ~100 unicode-range slices each, none of them
// a named subset, so there is nothing worth preloading: preload is off and the
// browser fetches only the slices whose characters a page actually uses (and
// only on pages whose stack names the family). No `weight`: the variable font
// is one file per slice covering every weight, instead of one file per weight.
const notoSC = Noto_Sans_SC({ variable: "--font-noto-sc", preload: false });
const notoJP = Noto_Sans_JP({ variable: "--font-noto-jp", preload: false });
const notoKR = Noto_Sans_KR({ variable: "--font-noto-kr", preload: false });

// Same class string on every page, so switching language never changes <html>'s
// className (React would then drop the `dark` class the theme script added).
export const fontVariables = [plexSans, plexThai, plexMono, notoSC, notoJP, notoKR]
  .map((font) => font.variable)
  .join(" ");
