import type { Metadata } from "next";
import { LANG_CODES, LANG_KEY, DEFAULT_LANG } from "@/lib/i18n";
import { themeScript } from "@/lib/theme";
import { fontVariables } from "../fonts";
import "../globals.css";

// Root layout for "/" only (a route group, so it is a second root layout next to
// app/[lang]/layout.tsx). "/" has no content of its own: it sends the visitor to
// /{lang}/ for the language the design's detectLang would pick.
export const metadata: Metadata = { title: "ES.API.IO" };

// Runs in <head>, before anything paints: saved choice (`esapi.lang`) wins, else
// the first of navigator.languages whose base tag we ship, else English — the
// design's loadPref('esapi.lang') || detectLang(). location.replace keeps "/" out
// of the back-button history. Without JS the page's link list does the job.
const redirectScript = `(function(){var have=${JSON.stringify(LANG_CODES)},l;try{l=localStorage.getItem("${LANG_KEY}")}catch(e){}if(have.indexOf(l)<0){l="${DEFAULT_LANG}";try{var ls=navigator.languages||[navigator.language||""];for(var i=0;i<ls.length;i++){var p=String(ls[i]).toLowerCase().split("-")[0];if(have.indexOf(p)>=0){l=p;break}}}catch(e){}}location.replace("/"+l+"/")})()`;

export default function RootRedirectLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang={DEFAULT_LANG} suppressHydrationWarning className={`${fontVariables} antialiased`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: redirectScript }} />
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-screen">{children}</body>
    </html>
  );
}
