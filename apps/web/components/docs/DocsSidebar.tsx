"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { DocsCopy } from "@/content/types";
import type { NavCat } from "./catalog";
import { MethodBadge } from "./MethodBadge";

// Shared shape of every sidebar row (design `base` style string).
const row =
  "flex w-full min-h-9 items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left no-underline transition-colors duration-200";
const ACTIVE = "bg-panel text-on-panel";

// Left docs nav (design: <aside aria-label="Docs navigation">).
// Open/active state is derived from the URL, not kept in state: the design opens
// exactly the category and subcategory of the page being shown, and every href
// nests inside its parent's (/th/docs/data/ ⊃ /th/docs/data/users/ ⊃ …/get-users/),
// so "is the pathname at or under this href" says which rows are expanded and
// highlighted. This lives in the docs layout, so it survives navigation and
// re-renders when the pathname changes.
export function DocsSidebar({
  root,
  tree,
  t,
}: {
  root: string;
  tree: NavCat[];
  t: Pick<DocsCopy, "gettingStarted" | "categories">;
}) {
  // trailingSlash: true makes every docs URL end in "/"; normalise in case a
  // pathname arrives without it so prefix matching can't hit /data-x for /data.
  const raw = usePathname();
  const pathname = raw.endsWith("/") ? raw : `${raw}/`;
  const under = (href: string) => pathname.startsWith(href);

  const curCat = tree.find((cat) => under(cat.href));
  const curSub = curCat?.subs.find((sub) => under(sub.href));
  const curEp = curSub?.eps.find((ep) => pathname === ep.href);

  return (
    <aside
      aria-label="Docs navigation"
      className="box-border flex max-w-[290px] flex-[1_1_240px] flex-col gap-1 border-r border-line px-3.5 py-5"
    >
      <Link href={root} className={`${row} text-[15px] font-semibold ${curCat ? "text-ink" : ACTIVE}`}>
        {t.gettingStarted}
      </Link>
      <p className="mt-3.5 mb-1 ml-2.5 text-xs font-bold tracking-[0.06em] text-link">{t.categories}</p>

      {tree.map((cat) => {
        const expanded = cat === curCat;
        const onCatPage = expanded && pathname === cat.href;
        return (
          <div key={cat.id} className="flex flex-col gap-0.5">
            {/* Clicking the category you're already on collapses it by going back
                to the landing, as the design's go(-1) does. */}
            <Link
              href={onCatPage ? root : cat.href}
              aria-expanded={expanded}
              className={`${row} text-[15px] font-semibold ${onCatPage ? ACTIVE : "text-ink"}`}
            >
              <span>{cat.name}</span>
              <span className="font-mono text-xs opacity-70" aria-hidden="true">
                {expanded ? "−" : "+"}
              </span>
            </Link>

            {expanded && (
              <div className="ml-2.5 flex flex-col gap-0.5 border-l border-line pl-2">
                {cat.subs.map((sub) => {
                  const subOpen = sub === curSub;
                  const subStyle =
                    subOpen && !curEp ? `${ACTIVE} font-semibold` : subOpen ? "bg-tint text-ink font-semibold" : "text-ink2";
                  return (
                    <div key={sub.id} className="flex flex-col gap-0.5">
                      <Link
                        href={sub.href}
                        aria-current={subOpen && !curEp ? "page" : undefined}
                        className={`${row} text-sm ${subStyle}`}
                      >
                        {sub.name}
                      </Link>
                      {subOpen && (
                        <div className="mt-0.5 mb-1.5 ml-1.5 flex flex-col gap-0.5">
                          {sub.eps.map((ep) => {
                            const active = ep === curEp;
                            return (
                              <Link
                                key={ep.href}
                                href={ep.href}
                                aria-current={active ? "page" : undefined}
                                className={`flex min-h-8 w-full items-center gap-1.5 rounded-[7px] px-2 py-1 text-left font-mono text-xs no-underline transition-colors duration-200 ${
                                  active ? ACTIVE : "text-ink"
                                }`}
                              >
                                <MethodBadge method={ep.method} />
                                <span className="truncate">{ep.path}</span>
                              </Link>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
    </aside>
  );
}
