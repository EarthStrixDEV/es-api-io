import { LanguageLinks, Wordmark } from "@/components/LanguageLinks";

// "/" — the layout's script has normally redirected before this paints. This
// list is the no-JS fallback (and what a crawler sees).
export default function LanguagePickerPage() {
  return (
    <main className="mx-auto flex max-w-[640px] flex-col gap-6 px-8 py-20">
      <Wordmark />
      <LanguageLinks />
    </main>
  );
}
