import type { Metadata } from "next";
import Link from "next/link";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { LessonPlayer } from "@/components/learn/LessonPlayer";
import { content, resolveLang } from "@/content";
import { pathModules } from "@/content/shared";
import { fmt, localePath } from "@/lib/i18n";
import "./learn.css";

export async function generateMetadata({ params }: PageProps<"/[lang]/learn">): Promise<Metadata> {
  const { copy } = content[await resolveLang(params)].learn;
  return { title: copy.h1, description: copy.sub };
}

// Learn page (design: Learn.dc.html). Static shell; only the lesson player and
// its quiz are client components.
export default async function LearnPage({ params }: PageProps<"/[lang]/learn">) {
  const lang = await resolveLang(params);
  const { common } = content[lang];
  const { copy: learn, lessons, pathModules: modules } = content[lang].learn;

  return (
    <>
      <SiteHeader lang={lang} t={common} />
      <main>
        <section className="mx-auto flex max-w-[1200px] flex-col gap-3.5 px-8 pt-14 pb-6">
          <h1 className="rise d1 text-[52px] leading-[1.08] font-extrabold tracking-[-0.02em]">{learn.h1}</h1>
          <p className="max-w-[720px] text-lg text-muted">{learn.sub}</p>
        </section>

        <LessonPlayer lessons={lessons} t={learn} />

        <section className="border-t border-line bg-surface">
          <div className="mx-auto flex max-w-[1200px] flex-col gap-7 px-8 pt-16 pb-[72px]">
            <h2 className="text-[34px] leading-[1.2] tracking-[-0.02em]">{learn.pathH2}</h2>
            <div className="grid grid-cols-[repeat(auto-fit,minmax(250px,1fr))] gap-4">
              {pathModules.map((m) => (
                <div key={m.id} className="flex flex-col gap-2.5 rounded-lg border border-line bg-bg p-6">
                  <h3 className="text-xl">{modules[m.id].title}</h3>
                  <p className="text-[15px] text-muted">{modules[m.id].desc}</p>
                  {/* Every card points at the docs landing, as in the design. */}
                  <Link href={localePath(lang, "/docs/")} className="mt-auto text-sm font-semibold">
                    {fmt(learn.tryWith, { x: m.x })}
                  </Link>
                </div>
              ))}
            </div>
          </div>
        </section>
      </main>
      <SiteFooter lang={lang} t={common} current="/learn/" />
    </>
  );
}
