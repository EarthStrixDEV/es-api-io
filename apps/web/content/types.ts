import type { ControlQuery, DataTypeId, docsLabels, FlowStepId, learnLabels, PathModuleId } from "./shared";

// The one shape every language implements. Each content/<lang>/ module is
// annotated with these types, so a missing or misspelled key is a type error,
// and content/index.ts maps every Lang to a full Content.

type Quad<T> = readonly [T, T, T, T];
type TitleDesc = { title: string; desc: string };

// ---------- Shared UI (design COMMON + About's startLearning) ----------
export type CommonCopy = {
  navHome: string;
  navDocs: string;
  navLearn: string;
  navAbout: string;
  ctaDocs: string;
  startLearning: string;
  // Accessible name of the language <select>.
  language: string;
  themeToggle: string;
  toLight: string;
  toDark: string;
};

// ---------- Home (design PAGE in Main.dc.html) ----------
export type HomeContent = {
  copy: {
    heroH1: string;
    heroSub: string;
    btnStartDocs: string;
    btnPlayground: string;
    typesH2: string;
    latH2: string;
    latP: string;
    latNote: string;
    pgH2: string;
    pgP: string;
    pgBtn: string;
    qsH2: string;
    qsP: string;
    qsLink: string;
    footerNote: string;
  };
  typeDescs: Record<DataTypeId, string>;
};

// ---------- Learn (design PAGE + LESSONS in Learn.dc.html) ----------
// Every lesson diagram has exactly four boxes laid out in four equal columns,
// and each step points the packet at one of them. A 4-tuple plus a 0..3 index
// makes "step points at a box that doesn't exist" a type error.
export type NodeIndex = 0 | 1 | 2 | 3;
export type DiagramNode = { icon: string; label: string; sub: string };

export type Step = {
  at: NodeIndex;
  chip: string;
  // The design paints the MISS and DROP chips red instead of accent; a flag on
  // the step says so here instead of a string match on the chip text.
  alert?: true;
  title: string;
  text: string;
  code: string;
};

export type Lesson = {
  id: string;
  label: string;
  title: string;
  nodes: Quad<DiagramNode>;
  tryIt: string;
  steps: readonly Step[];
  quiz: { q: string; options: readonly string[]; answer: number; why: string };
};

export type LearnCopy = typeof learnLabels & {
  h1: string;
  sub: string;
  prev: string;
  next: string;
  play: string;
  pause: string;
  tryIt: string;
  correct: string;
  wrong: string;
  pathH2: string;
  // Templates for fmt(): "{a} / {b}" and "{x}".
  stepOf: string;
  tryWith: string;
};

export type LearnContent = {
  copy: LearnCopy;
  lessons: readonly Lesson[];
  pathModules: Record<PathModuleId, TitleDesc>;
};

// ---------- About (design PAGE in About.dc.html + its hard-coded rows) ----------
export type AboutContent = {
  copy: {
    h1: string;
    sub: string;
    learnInteractive: string;
    traceCaption: string;
    principlesH2: string;
    howH2: string;
    builtH2: string;
    contactH2: string;
    contactP: string;
    goLearn: string;
  };
  principles: Quad<TitleDesc>;
  flowDescs: Record<FlowStepId, string>;
  audiences: Quad<TitleDesc>;
};

// ---------- Docs (design PAGE + CATS in Docs.dc.html) ----------
export type DocsCopy = typeof docsLabels & {
  searchLabel: string;
  searchPh: string;
  clear: string;
  resultsLabel: string;
  // Templates for fmt(): {n} and {x}.
  found: string;
  none: string;
  noneHint: string;
  kbd: string;
  groupTag: string;
  subIn: string;
  gettingStarted: string;
  categories: string;
  indexIntro: string;
  mainCats: string;
  mainCat: string;
  qs: readonly [string, string, string];
  ctrlP: string;
  openSub: string;
  subOf: string;
  subTip: string;
  descCol: string;
  ctrlNote: string;
  respH: string;
  siblingsH: string;
  send: string;
  sendHint: string;
  sampleTag: string;
};

export type Method = "GET" | "POST" | "WS" | "PURGE";

export type DocsParam = { name: string; type: string; def: string; desc: string };

export type DocsEndpoint = {
  method: Method;
  path: string;
  title: string;
  summary: string;
  params: DocsParam[];
  guide: string[];
  curl: string;
  resp: string;
  status: string;
};

export type DocsSubcategory = { id: string; name: string; desc: string; eps: DocsEndpoint[] };
export type DocsCategory = { id: string; name: string; desc: string; subs: DocsSubcategory[] };

export type DocsContent = {
  copy: DocsCopy;
  controlEffects: Record<ControlQuery, string>;
  // Same ids, slugs and order in every language (content/index.ts checks it),
  // so /th/docs/x/ and /en/docs/x/ are the same page.
  catalog: readonly DocsCategory[];
};

// ---------- Everything one language provides ----------
export type Content = {
  common: CommonCopy;
  home: HomeContent;
  learn: LearnContent;
  about: AboutContent;
  docs: DocsContent;
};
