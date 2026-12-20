/**
 * A small GraphQL engine for /v1/graphql: parse, validate and execute documents against a schema
 * written as a TypeScript table (the ES.API.IO schema lives in graphqlSchema.ts).
 *
 * Why hand-rolled instead of graphql-js or GraphQL Yoga (measured 20 Dec 2026; the numbers and the
 * method are in the header of routes/graphql.ts): Workers Free gives each request 10 ms of CPU, and
 * this mock API's traffic is sparse, so many requests land on a cold isolate. On a cold isolate
 * graphql-js spent several times that budget on its first query, mostly compiling its own
 * validation and execution code. This file is small enough that its first query stays cheap.
 *
 * What it supports: query and subscription operations, variables with defaults, aliases,
 * fragments, inline fragments, @skip/@include, __typename and the full introspection schema
 * (GraphiQL, codegen tools and graphql-ws clients build their client schema from it).
 * Schema side: object, scalar and enum types only, which is all the mock schema needs.
 * Left out on purpose: mutations (the mock stores nothing), interfaces, unions, input objects,
 * and the "overlapping fields can be merged" rule (when one response key has two different
 * fields, the first one wins instead of failing validation).
 *
 * Pure TypeScript with no Workers APIs, so the unit tests run it directly.
 */

// ---------------------------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------------------------

export interface SourceLocation {
  line: number;
  column: number;
}
export type PathKey = string | number;

/** An entry of the response's "errors" list, shaped as the GraphQL spec (section 7.1.2) says. */
export class GraphQLError extends Error {
  locations?: SourceLocation[];
  path?: PathKey[];
  extensions?: Record<string, unknown>;

  constructor(
    message: string,
    opts: { locations?: SourceLocation[]; path?: PathKey[]; extensions?: Record<string, unknown> } = {},
  ) {
    // Built without a stack trace. These errors are answers for the client (toJSON leaves the
    // stack out), and V8 captures a trace for every Error: measured in Node, ~10 µs each against
    // ~0.6 µs without, so 100 validation errors cost ~1 ms and thousands of field errors (one per
    // aliased relation field under ?errors=partial) took ~190 ms before MAX_FIELD_ERRORS.
    const V8Error = Error as { stackTraceLimit?: number };
    const limit = V8Error.stackTraceLimit;
    V8Error.stackTraceLimit = 0;
    super(message);
    V8Error.stackTraceLimit = limit;
    this.locations = opts.locations;
    this.path = opts.path;
    this.extensions = opts.extensions;
  }

  /** JSON.stringify uses this, so errors serialize without stack traces or class fields. */
  toJSON() {
    return {
      message: this.message,
      ...(this.locations && { locations: this.locations }),
      ...(this.path && { path: this.path }),
      ...(this.extensions && { extensions: this.extensions }),
    };
  }
}

/**
 * Thrown (by a resolver or by the engine) to stop the whole execution instead of nulling one
 * field. Used for resource budgets: a query that is too big should fail clearly as a whole, not
 * come back as a response with dozens of nulled fields.
 */
export class ExecutionAborted extends GraphQLError {}

/** A source text that error locations point into; lineStarts is filled in by the first locate(). */
interface Located {
  source: string;
  lineStarts?: number[];
}

/**
 * Line and column (both 1-based) of a character offset. The line starts are found once per
 * document, on the first error that needs a location (most requests have none); each lookup after
 * that is a binary search. Rescanning the source for every error was O(errors × length): a 16 KB
 * document with thousands of errors spent seconds here.
 */
function locate(doc: Located, offset: number): SourceLocation {
  let starts = doc.lineStarts;
  if (!starts) {
    starts = [0];
    const s = doc.source;
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i);
      // \r\n counts as one line break: the line starts after the \n, so a lone \r breaks it too.
      if (c === 10 || (c === 13 && s.charCodeAt(i + 1) !== 10)) starts.push(i + 1);
    }
    doc.lineStarts = starts;
  }
  // The last line start at or before offset.
  let lo = 0;
  let hi = starts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (starts[mid]! <= offset) lo = mid;
    else hi = mid - 1;
  }
  return { line: lo + 1, column: offset - starts[lo]! + 1 };
}

// ---------------------------------------------------------------------------------------------
// AST (executable documents only). Nodes keep the character offset `at` instead of a line and
// column, because offsets are free to record and most requests never produce an error.
// ---------------------------------------------------------------------------------------------

export type TypeRef = { kind: "LIST"; ofType: TypeRef } | { kind: "NON_NULL"; ofType: TypeRef } | { kind: "NAMED"; name: string };

export type ValueNode =
  | { kind: "Variable"; name: string; at: number }
  | { kind: "Int" | "Float" | "String" | "Enum"; value: string; at: number }
  | { kind: "Boolean"; value: boolean; at: number }
  | { kind: "Null"; at: number }
  | { kind: "List"; values: ValueNode[]; at: number }
  | { kind: "Object"; fields: { name: string; value: ValueNode }[]; at: number };

export interface ArgumentNode {
  name: string;
  value: ValueNode;
  at: number;
}
export interface DirectiveNode {
  name: string;
  args: ArgumentNode[];
  at: number;
}
export interface FieldNode {
  kind: "Field";
  alias?: string;
  name: string;
  args: ArgumentNode[];
  directives: DirectiveNode[];
  selections?: SelectionNode[];
  at: number;
}
export interface FragmentSpreadNode {
  kind: "FragmentSpread";
  name: string;
  directives: DirectiveNode[];
  at: number;
}
export interface InlineFragmentNode {
  kind: "InlineFragment";
  typeCondition?: string;
  directives: DirectiveNode[];
  selections: SelectionNode[];
  at: number;
}
export type SelectionNode = FieldNode | FragmentSpreadNode | InlineFragmentNode;

export interface VariableDefinitionNode {
  name: string;
  type: TypeRef;
  defaultValue?: ValueNode;
  at: number;
}
export type OperationType = "query" | "mutation" | "subscription";
export interface OperationNode {
  operation: OperationType;
  name?: string;
  varDefs: VariableDefinitionNode[];
  directives: DirectiveNode[];
  selections: SelectionNode[];
  at: number;
}
export interface FragmentNode {
  name: string;
  typeCondition: string;
  directives: DirectiveNode[];
  selections: SelectionNode[];
  at: number;
}
export interface DocumentNode extends Located {
  operations: OperationNode[];
  /** Every fragment definition in source order, duplicates included (validation reports them). */
  fragmentList: FragmentNode[];
  /** First definition of each fragment name, for lookups. */
  fragments: Map<string, FragmentNode>;
}

// ---------------------------------------------------------------------------------------------
// Lexer
// ---------------------------------------------------------------------------------------------

type TokenKind = "Punct" | "Name" | "Int" | "Float" | "String" | "EOF";
interface Token {
  kind: TokenKind;
  value: string;
  start: number;
}

const PUNCTUATORS = "!$&()[]{}:=@|";
const NUMBER = /-?(?:0|[1-9][0-9]*)(\.[0-9]+)?([eE][+-]?[0-9]+)?/y;
const isNameStart = (c: number) => (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 95;
const isNameContinue = (c: number) => isNameStart(c) || (c >= 48 && c <= 57);

function syntaxError(src: string, at: number, message: string): GraphQLError {
  return new GraphQLError(`Syntax Error: ${message}`, {
    locations: [locate({ source: src }, at)],
    extensions: { code: "GRAPHQL_PARSE_FAILED" },
  });
}

class Lexer {
  private pos = 0;
  constructor(private readonly src: string) {}

  next(): Token {
    const s = this.src;
    let i = this.pos;
    // Skip "ignored tokens": whitespace, line breaks, commas, comments and a byte order mark.
    for (;;) {
      const c = s.charCodeAt(i);
      if (c === 32 || c === 9 || c === 10 || c === 13 || c === 44 || c === 0xfeff) {
        i++;
      } else if (c === 35) {
        while (i < s.length && s.charCodeAt(i) !== 10 && s.charCodeAt(i) !== 13) i++;
      } else {
        break;
      }
    }
    const start = i;
    if (i >= s.length) {
      this.pos = i;
      return { kind: "EOF", value: "<EOF>", start };
    }
    const ch = s[i]!;
    const code = s.charCodeAt(i);

    if (PUNCTUATORS.includes(ch)) {
      this.pos = i + 1;
      return { kind: "Punct", value: ch, start };
    }
    if (ch === ".") {
      if (!s.startsWith("...", i)) throw syntaxError(s, start, 'Unexpected ".", did you mean "..."?');
      this.pos = i + 3;
      return { kind: "Punct", value: "...", start };
    }
    if (isNameStart(code)) {
      let j = i + 1;
      while (isNameContinue(s.charCodeAt(j))) j++;
      this.pos = j;
      return { kind: "Name", value: s.slice(i, j), start };
    }
    if (ch === "-" || (code >= 48 && code <= 57)) {
      NUMBER.lastIndex = i;
      const m = NUMBER.exec(s);
      // A number glued to a name, a dot or another digit (e.g. "12abc", "1.", "01") is invalid.
      const after = m ? s.charCodeAt(i + m[0].length) : NaN;
      if (!m || isNameContinue(after) || after === 46) throw syntaxError(s, start, "Invalid number.");
      this.pos = i + m[0].length;
      return { kind: m[1] || m[2] ? "Float" : "Int", value: m[0], start };
    }
    if (ch === '"') return s.startsWith('"""', i) ? this.blockString(start) : this.string(start);
    throw syntaxError(s, start, `Unexpected character: ${JSON.stringify(ch)}.`);
  }

  private string(start: number): Token {
    const s = this.src;
    let i = start + 1;
    let out = "";
    for (;;) {
      if (i >= s.length) throw syntaxError(s, start, "Unterminated string.");
      const c = s.charCodeAt(i);
      if (c === 10 || c === 13) throw syntaxError(s, start, "Unterminated string.");
      if (c === 34) break;
      if (c !== 92) {
        out += s[i];
        i++;
        continue;
      }
      const e = s[i + 1];
      const simple: Record<string, string> = { '"': '"', "\\": "\\", "/": "/", b: "\b", f: "\f", n: "\n", r: "\r", t: "\t" };
      if (e !== undefined && Object.hasOwn(simple, e)) {
        out += simple[e];
        i += 2;
      } else if (e === "u" && /^[0-9a-fA-F]{4}$/.test(s.slice(i + 2, i + 6))) {
        out += String.fromCharCode(parseInt(s.slice(i + 2, i + 6), 16));
        i += 6;
      } else {
        throw syntaxError(s, i, "Invalid character escape sequence.");
      }
    }
    this.pos = i + 1;
    return { kind: "String", value: out, start };
  }

  /** """block strings""": raw text, common indentation and blank edge lines removed (spec 2.9.4). */
  private blockString(start: number): Token {
    const s = this.src;
    let i = start + 3;
    let raw = "";
    for (;;) {
      if (i >= s.length) throw syntaxError(s, start, "Unterminated string.");
      if (s.startsWith('"""', i)) break;
      if (s.startsWith('\\"""', i)) {
        raw += '"""';
        i += 4;
      } else {
        raw += s[i];
        i++;
      }
    }
    this.pos = i + 3;
    const lines = raw.split(/\r\n|[\n\r]/);
    let indent = Infinity;
    for (const line of lines.slice(1)) {
      const lead = line.length - line.trimStart().length;
      if (lead < line.length) indent = Math.min(indent, lead);
    }
    const body = lines.map((l, n) => (n === 0 || indent === Infinity ? l : l.slice(indent)));
    while (body.length && body[0]!.trim() === "") body.shift();
    while (body.length && body[body.length - 1]!.trim() === "") body.pop();
    return { kind: "String", value: body.join("\n"), start };
  }
}

// ---------------------------------------------------------------------------------------------
// Parser (recursive descent over the executable-document grammar, spec section 2)
// ---------------------------------------------------------------------------------------------

/**
 * Selection sets and list/object values may nest at most this deep. Without a cap a 16 KB body of
 * "{a{a{a..." recurses thousands of times in the parser, validator and executor and can overflow
 * the stack. Real queries are far shallower: GraphiQL's introspection query nests about 13 levels.
 */
export const MAX_DEPTH = 40;

class Parser {
  private lexer: Lexer;
  private tok: Token;
  private depth = 0;

  constructor(private readonly src: string) {
    this.lexer = new Lexer(src);
    this.tok = this.lexer.next();
  }

  document(): DocumentNode {
    const operations: OperationNode[] = [];
    const fragmentList: FragmentNode[] = [];
    // do/while: a document needs at least one definition, so an empty body is "Unexpected <EOF>".
    do {
      if (this.is("Punct", "{")) operations.push(this.operation());
      else if (this.is("Name", "query") || this.is("Name", "mutation") || this.is("Name", "subscription")) operations.push(this.operation());
      else if (this.is("Name", "fragment")) fragmentList.push(this.fragment());
      else throw this.unexpected();
    } while (this.tok.kind !== "EOF");
    const fragments = new Map<string, FragmentNode>();
    for (const f of fragmentList) if (!fragments.has(f.name)) fragments.set(f.name, f);
    return { source: this.src, operations, fragmentList, fragments };
  }

  private is(kind: TokenKind, value?: string): boolean {
    return this.tok.kind === kind && (value === undefined || this.tok.value === value);
  }

  private advance(): Token {
    const t = this.tok;
    this.tok = this.lexer.next();
    return t;
  }

  private expect(kind: TokenKind, value?: string): Token {
    if (!this.is(kind, value)) throw this.unexpected(value ?? kind);
    return this.advance();
  }

  private unexpected(expected?: string): GraphQLError {
    const got = this.tok.kind === "EOF" ? "<EOF>" : JSON.stringify(this.tok.value);
    return syntaxError(this.src, this.tok.start, expected ? `Expected ${expected}, found ${got}.` : `Unexpected ${got}.`);
  }

  private nest(at: number): void {
    if (++this.depth > MAX_DEPTH) throw syntaxError(this.src, at, `Query is nested too deeply (at most ${MAX_DEPTH} levels).`);
  }

  private operation(): OperationNode {
    const at = this.tok.start;
    if (this.is("Punct", "{")) return { operation: "query", varDefs: [], directives: [], selections: this.selectionSet(), at };
    const operation = this.advance().value as OperationType;
    const name = this.is("Name") ? this.advance().value : undefined;
    const varDefs: VariableDefinitionNode[] = [];
    if (this.is("Punct", "(")) {
      this.advance();
      do {
        const vat = this.expect("Punct", "$").start;
        const vname = this.expect("Name").value;
        this.expect("Punct", ":");
        const type = this.type();
        let defaultValue: ValueNode | undefined;
        if (this.is("Punct", "=")) {
          this.advance();
          defaultValue = this.value(true);
        }
        this.directives(); // directives on variable definitions are legal syntax; none are supported, so they are dropped
        varDefs.push({ name: vname, type, defaultValue, at: vat });
      } while (!this.is("Punct", ")"));
      this.advance();
    }
    return { operation, name, varDefs, directives: this.directives(), selections: this.selectionSet(), at };
  }

  private fragment(): FragmentNode {
    const at = this.advance().start; // "fragment"
    if (this.is("Name", "on")) throw this.unexpected("a fragment name");
    const name = this.expect("Name").value;
    this.expect("Name", "on");
    const typeCondition = this.expect("Name").value;
    return { name, typeCondition, directives: this.directives(), selections: this.selectionSet(), at };
  }

  private type(): TypeRef {
    let t: TypeRef;
    if (this.is("Punct", "[")) {
      this.advance();
      t = { kind: "LIST", ofType: this.type() };
      this.expect("Punct", "]");
    } else {
      t = { kind: "NAMED", name: this.expect("Name").value };
    }
    if (this.is("Punct", "!")) {
      this.advance();
      t = { kind: "NON_NULL", ofType: t };
    }
    return t;
  }

  private selectionSet(): SelectionNode[] {
    const at = this.expect("Punct", "{").start;
    this.nest(at);
    const out: SelectionNode[] = [];
    do out.push(this.selection());
    while (!this.is("Punct", "}"));
    this.advance();
    this.depth--;
    return out;
  }

  private selection(): SelectionNode {
    const at = this.tok.start;
    if (this.is("Punct", "...")) {
      this.advance();
      if (this.is("Name") && this.tok.value !== "on") {
        return { kind: "FragmentSpread", name: this.advance().value, directives: this.directives(), at };
      }
      let typeCondition: string | undefined;
      if (this.is("Name", "on")) {
        this.advance();
        typeCondition = this.expect("Name").value;
      }
      return { kind: "InlineFragment", typeCondition, directives: this.directives(), selections: this.selectionSet(), at };
    }
    const first = this.expect("Name").value;
    let alias: string | undefined;
    let name = first;
    if (this.is("Punct", ":")) {
      this.advance();
      alias = first;
      name = this.expect("Name").value;
    }
    const args = this.arguments(false);
    const directives = this.directives();
    const selections = this.is("Punct", "{") ? this.selectionSet() : undefined;
    return { kind: "Field", alias, name, args, directives, selections, at };
  }

  private arguments(isConst: boolean): ArgumentNode[] {
    if (!this.is("Punct", "(")) return [];
    this.advance();
    const out: ArgumentNode[] = [];
    do {
      const at = this.tok.start;
      const name = this.expect("Name").value;
      this.expect("Punct", ":");
      out.push({ name, value: this.value(isConst), at });
    } while (!this.is("Punct", ")"));
    this.advance();
    return out;
  }

  private directives(): DirectiveNode[] {
    const out: DirectiveNode[] = [];
    while (this.is("Punct", "@")) {
      const at = this.advance().start;
      out.push({ name: this.expect("Name").value, args: this.arguments(false), at });
    }
    return out;
  }

  /** isConst: default values of variables may not reference other variables. */
  private value(isConst: boolean): ValueNode {
    const t = this.tok;
    const at = t.start;
    switch (t.kind) {
      case "Int":
      case "Float":
      case "String":
        this.advance();
        return { kind: t.kind, value: t.value, at };
      case "Name":
        this.advance();
        if (t.value === "true" || t.value === "false") return { kind: "Boolean", value: t.value === "true", at };
        if (t.value === "null") return { kind: "Null", at };
        return { kind: "Enum", value: t.value, at };
      case "Punct":
        if (t.value === "$" && !isConst) {
          this.advance();
          return { kind: "Variable", name: this.expect("Name").value, at };
        }
        if (t.value === "[") {
          this.advance();
          this.nest(at);
          const values: ValueNode[] = [];
          while (!this.is("Punct", "]")) values.push(this.value(isConst));
          this.advance();
          this.depth--;
          return { kind: "List", values, at };
        }
        if (t.value === "{") {
          this.advance();
          this.nest(at);
          const fields: { name: string; value: ValueNode }[] = [];
          while (!this.is("Punct", "}")) {
            const name = this.expect("Name").value;
            this.expect("Punct", ":");
            fields.push({ name, value: this.value(isConst) });
          }
          this.advance();
          this.depth--;
          return { kind: "Object", fields, at };
        }
    }
    throw this.unexpected();
  }
}

/** Parses an executable GraphQL document. Throws GraphQLError (code GRAPHQL_PARSE_FAILED). */
export function parse(source: string): DocumentNode {
  return new Parser(source).document();
}

// ---------------------------------------------------------------------------------------------
// Schema
// ---------------------------------------------------------------------------------------------

/** Compact type notation for schema tables: t("[Post!]!") is a non-null list of non-null Post. */
export function t(spec: string): TypeRef {
  if (spec.endsWith("!")) return { kind: "NON_NULL", ofType: t(spec.slice(0, -1)) };
  if (spec.startsWith("[")) return { kind: "LIST", ofType: t(spec.slice(1, -1)) };
  return { kind: "NAMED", name: spec };
}

export function printType(ref: TypeRef): string {
  if (ref.kind === "NON_NULL") return `${printType(ref.ofType)}!`;
  if (ref.kind === "LIST") return `[${printType(ref.ofType)}]`;
  return ref.name;
}

function namedOf(ref: TypeRef): string {
  return ref.kind === "NAMED" ? ref.name : namedOf(ref.ofType);
}

/**
 * Events for one subscription. The WebSocket layer owns the timing (so a "complete" from the
 * client cancels the timer at once) and calls next() every intervalMs; undefined ends the stream.
 */
export interface SourceStream {
  intervalMs: number;
  next(): unknown;
}

export interface ArgDef {
  type: TypeRef;
  /** A plain JS value; introspection prints it back as a GraphQL literal. */
  defaultValue?: unknown;
  description?: string;
}

// `any` for parent and args: each resolver knows its own source shape, and the engine has already
// checked the arguments against `args` before calling it.
export interface FieldDef<C> {
  type: TypeRef;
  description?: string;
  args?: Record<string, ArgDef>;
  /** Without resolve the field reads parent[fieldName]. */
  resolve?(parent: any, args: Record<string, any>, ctx: C): unknown;
  /** Subscription root fields only: starts the event stream. */
  subscribe?(args: Record<string, any>, ctx: C): SourceStream;
}

export interface ObjectType<C> {
  kind: "OBJECT";
  name: string;
  description?: string;
  fields: Record<string, FieldDef<C>>;
}
export interface ScalarType {
  kind: "SCALAR";
  name: string;
  description?: string;
}
export interface EnumType {
  kind: "ENUM";
  name: string;
  description?: string;
  values: readonly string[];
}
export type NamedType<C> = ObjectType<C> | ScalarType | EnumType;

export interface Schema<C> {
  /** A Map, not an object: names come from user input, and "constructor" must not find Object.prototype. */
  types: Map<string, NamedType<C>>;
  query: ObjectType<C>;
  subscription?: ObjectType<C>;
  /** __schema and __type, reachable only from the query root. */
  meta: { schema: FieldDef<C>; type: FieldDef<C> };
}

const BUILT_IN_SCALARS: ScalarType[] = [
  { kind: "SCALAR", name: "ID", description: "A unique identifier, serialized as a String." },
  { kind: "SCALAR", name: "String", description: "UTF-8 text." },
  { kind: "SCALAR", name: "Int", description: "A signed 32-bit integer." },
  { kind: "SCALAR", name: "Float", description: "A double-precision floating-point number." },
  { kind: "SCALAR", name: "Boolean", description: "true or false." },
];

/** The only directives the executor understands; validation rejects any other. */
const DIRECTIVES = [
  {
    name: "include",
    description: "Include this field or fragment only when `if` is true.",
    locations: ["FIELD", "FRAGMENT_SPREAD", "INLINE_FRAGMENT"],
    args: { if: { type: t("Boolean!"), description: "Included when true." } } as Record<string, ArgDef>,
  },
  {
    name: "skip",
    description: "Skip this field or fragment when `if` is true.",
    locations: ["FIELD", "FRAGMENT_SPREAD", "INLINE_FRAGMENT"],
    args: { if: { type: t("Boolean!"), description: "Skipped when true." } } as Record<string, ArgDef>,
  },
];

const TYPENAME_FIELD: FieldDef<unknown> = { type: t("String!") };

/** Builds a schema: adds the built-in scalars and the introspection types to the given types. */
export function makeSchema<C>(def: { types: NamedType<C>[]; query: string; subscription?: string }): Schema<C> {
  const types = new Map<string, NamedType<C>>();
  for (const s of BUILT_IN_SCALARS) types.set(s.name, s);
  for (const ty of def.types) types.set(ty.name, ty);
  const asObject = (name: string) => {
    const ty = types.get(name);
    if (ty?.kind !== "OBJECT") throw new Error(`Root type ${name} must be an object type`);
    return ty;
  };
  const schema: Schema<C> = {
    types,
    query: asObject(def.query),
    subscription: def.subscription ? asObject(def.subscription) : undefined,
    meta: {
      schema: { type: t("__Schema!"), resolve: () => schema },
      type: { type: t("__Type"), args: { name: { type: t("String!") } }, resolve: (_p, a) => types.get(a.name) ?? null },
    },
  };
  for (const m of introspectionTypes(schema)) types.set(m.name, m);
  return schema;
}

/** Prints a JS default value as a GraphQL literal, as __InputValue.defaultValue requires. */
function printLiteral(v: unknown): string | null {
  if (v === undefined) return null;
  if (typeof v === "string") return JSON.stringify(v);
  return String(v);
}

/**
 * The introspection types (spec section 4.5), written as ordinary object types so the same
 * executor runs them. A __Type source is either a named type from schema.types or a LIST/NON_NULL
 * wrapper TypeRef; NAMED refs are swapped for the named type before they reach a resolver.
 */
function introspectionTypes<C>(schema: Schema<C>): NamedType<C>[] {
  type Src = NamedType<C> | { kind: "LIST" | "NON_NULL"; ofType: TypeRef };
  const toType = (ref: TypeRef): Src | null => (ref.kind === "NAMED" ? (schema.types.get(ref.name) ?? null) : ref);
  const entries = <V>(o: Record<string, V>) => Object.entries(o).map(([name, def]) => ({ name, def }));
  const includeDeprecated = { includeDeprecated: { type: t("Boolean"), defaultValue: false } };
  const notDeprecated = {
    isDeprecated: { type: t("Boolean!"), resolve: () => false },
    deprecationReason: { type: t("String"), resolve: () => null },
  };
  return [
    {
      kind: "OBJECT",
      name: "__Schema",
      fields: {
        description: { type: t("String"), resolve: () => null },
        types: { type: t("[__Type!]!"), resolve: () => [...schema.types.values()] },
        queryType: { type: t("__Type!"), resolve: () => schema.query },
        mutationType: { type: t("__Type"), resolve: () => null },
        subscriptionType: { type: t("__Type"), resolve: () => schema.subscription ?? null },
        directives: { type: t("[__Directive!]!"), resolve: () => DIRECTIVES },
      },
    },
    {
      kind: "OBJECT",
      name: "__Type",
      fields: {
        kind: { type: t("__TypeKind!"), resolve: (x: Src) => x.kind },
        name: { type: t("String"), resolve: (x: Src) => ("name" in x ? x.name : null) },
        description: { type: t("String"), resolve: (x: Src) => ("description" in x ? (x.description ?? null) : null) },
        specifiedByURL: { type: t("String"), resolve: () => null },
        isOneOf: { type: t("Boolean"), resolve: () => null },
        fields: { type: t("[__Field!]"), args: includeDeprecated, resolve: (x: Src) => (x.kind === "OBJECT" ? entries(x.fields) : null) },
        interfaces: { type: t("[__Type!]"), resolve: (x: Src) => (x.kind === "OBJECT" ? [] : null) },
        possibleTypes: { type: t("[__Type!]"), resolve: () => null },
        enumValues: {
          type: t("[__EnumValue!]"),
          args: includeDeprecated,
          resolve: (x: Src) => (x.kind === "ENUM" ? x.values.map((name) => ({ name })) : null),
        },
        inputFields: { type: t("[__InputValue!]"), args: includeDeprecated, resolve: () => null },
        ofType: { type: t("__Type"), resolve: (x: Src) => ("ofType" in x ? toType(x.ofType) : null) },
      },
    },
    {
      kind: "OBJECT",
      name: "__Field",
      fields: {
        name: { type: t("String!") },
        description: { type: t("String"), resolve: (f: { def: FieldDef<C> }) => f.def.description ?? null },
        args: { type: t("[__InputValue!]!"), args: includeDeprecated, resolve: (f: { def: FieldDef<C> }) => entries(f.def.args ?? {}) },
        type: { type: t("__Type!"), resolve: (f: { def: FieldDef<C> }) => toType(f.def.type) },
        ...notDeprecated,
      },
    },
    {
      kind: "OBJECT",
      name: "__InputValue",
      fields: {
        name: { type: t("String!") },
        description: { type: t("String"), resolve: (a: { def: ArgDef }) => a.def.description ?? null },
        type: { type: t("__Type!"), resolve: (a: { def: ArgDef }) => toType(a.def.type) },
        defaultValue: { type: t("String"), resolve: (a: { def: ArgDef }) => printLiteral(a.def.defaultValue) },
        ...notDeprecated,
      },
    },
    {
      kind: "OBJECT",
      name: "__EnumValue",
      fields: { name: { type: t("String!") }, description: { type: t("String"), resolve: () => null }, ...notDeprecated },
    },
    {
      kind: "OBJECT",
      name: "__Directive",
      fields: {
        name: { type: t("String!") },
        description: { type: t("String") },
        isRepeatable: { type: t("Boolean!"), resolve: () => false },
        locations: { type: t("[__DirectiveLocation!]!") },
        args: { type: t("[__InputValue!]!"), args: includeDeprecated, resolve: (d: (typeof DIRECTIVES)[number]) => entries(d.args) },
      },
    },
    {
      kind: "ENUM",
      name: "__TypeKind",
      values: ["SCALAR", "OBJECT", "INTERFACE", "UNION", "ENUM", "INPUT_OBJECT", "LIST", "NON_NULL"],
    },
    {
      kind: "ENUM",
      name: "__DirectiveLocation",
      values: [
        "QUERY", "MUTATION", "SUBSCRIPTION", "FIELD", "FRAGMENT_DEFINITION", "FRAGMENT_SPREAD", "INLINE_FRAGMENT",
        "VARIABLE_DEFINITION", "SCHEMA", "SCALAR", "OBJECT", "FIELD_DEFINITION", "ARGUMENT_DEFINITION", "INTERFACE",
        "UNION", "ENUM", "ENUM_VALUE", "INPUT_OBJECT", "INPUT_FIELD_DEFINITION",
      ],
    },
  ];
}

/** Field lookup that also knows the meta fields; hasOwn keeps "constructor" from matching. */
function getFieldDef<C>(schema: Schema<C>, type: ObjectType<C>, name: string): FieldDef<C> | undefined {
  if (name === "__typename") return TYPENAME_FIELD as FieldDef<C>;
  if (type === schema.query) {
    if (name === "__schema") return schema.meta.schema;
    if (name === "__type") return schema.meta.type;
  }
  return Object.hasOwn(type.fields, name) ? type.fields[name] : undefined;
}

// ---------------------------------------------------------------------------------------------
// Input values: literals and variables
// ---------------------------------------------------------------------------------------------

const INT_MAX = 2 ** 31 - 1;

/** Checks a JSON variable value against an input type and converts it (ID numbers become strings). */
function coerceInput<C>(schema: Schema<C>, v: unknown, type: TypeRef): { value: unknown } | { error: string } {
  if (type.kind === "NON_NULL") {
    if (v === null) return { error: `Expected non-nullable type "${printType(type)}" not to be null.` };
    return coerceInput(schema, v, type.ofType);
  }
  if (v === null) return { value: null };
  if (type.kind === "LIST") {
    // Input coercion lets a single value stand for a one-item list (spec 3.11).
    const items = Array.isArray(v) ? v : [v];
    const out: unknown[] = [];
    for (const item of items) {
      const r = coerceInput(schema, item, type.ofType);
      if ("error" in r) return r;
      out.push(r.value);
    }
    return { value: out };
  }
  const named = schema.types.get(type.name);
  const bad = (what: string) => ({ error: `${type.name} cannot represent ${what}: ${JSON.stringify(v)}` });
  if (named?.kind === "ENUM") return typeof v === "string" && named.values.includes(v) ? { value: v } : bad("value");
  switch (type.name) {
    case "Int":
      return typeof v === "number" && Number.isInteger(v) && Math.abs(v) <= INT_MAX ? { value: v } : bad("non-integer value");
    case "Float":
      return typeof v === "number" && Number.isFinite(v) ? { value: v } : bad("non numeric value");
    case "String":
      return typeof v === "string" ? { value: v } : bad("a non string value");
    case "Boolean":
      return typeof v === "boolean" ? { value: v } : bad("a non boolean value");
    case "ID":
      if (typeof v === "string") return { value: v };
      return typeof v === "number" && Number.isInteger(v) ? { value: String(v) } : bad("value");
  }
  return { error: `Unknown input type "${type.name}".` };
}

/** Is this literal valid for the type? Variables inside are checked separately. */
function isValidLiteral<C>(schema: Schema<C>, v: ValueNode, type: TypeRef): boolean {
  if (v.kind === "Variable") return true;
  if (type.kind === "NON_NULL") return v.kind !== "Null" && isValidLiteral(schema, v, type.ofType);
  if (v.kind === "Null") return true;
  if (type.kind === "LIST") {
    return v.kind === "List" ? v.values.every((x) => isValidLiteral(schema, x, type.ofType)) : isValidLiteral(schema, v, type.ofType);
  }
  const named = schema.types.get(type.name);
  if (named?.kind === "ENUM") return v.kind === "Enum" && named.values.includes(v.value);
  switch (type.name) {
    case "Int":
      return v.kind === "Int" && Math.abs(Number(v.value)) <= INT_MAX;
    case "Float":
      return v.kind === "Int" || v.kind === "Float";
    case "String":
      return v.kind === "String";
    case "Boolean":
      return v.kind === "Boolean";
    case "ID":
      return v.kind === "String" || v.kind === "Int";
  }
  return false;
}

/** Converts a (validated) literal to a JS value; ID literals written as numbers become strings. */
function valueFromAst(v: ValueNode, vars: Record<string, unknown>, type?: TypeRef): unknown {
  switch (v.kind) {
    case "Variable":
      return Object.hasOwn(vars, v.name) ? vars[v.name] : null;
    case "Int":
      return type && namedOf(type) === "ID" ? v.value : Number(v.value);
    case "Float":
      return Number(v.value);
    case "String":
    case "Enum":
    case "Boolean":
      return v.value;
    case "Null":
      return null;
    case "List": {
      const inner = type && type.kind === "NON_NULL" ? type.ofType : type;
      const itemType = inner && inner.kind === "LIST" ? inner.ofType : undefined;
      return v.values.map((x) => valueFromAst(x, vars, itemType));
    }
    case "Object":
      return Object.fromEntries(v.fields.map((f) => [f.name, valueFromAst(f.value, vars)]));
  }
}

function printValue(v: ValueNode): string {
  switch (v.kind) {
    case "Variable":
      return `$${v.name}`;
    case "String":
      return JSON.stringify(v.value);
    case "Null":
      return "null";
    case "List":
      return `[${v.values.map(printValue).join(", ")}]`;
    case "Object":
      return `{${v.fields.map((f) => `${f.name}: ${printValue(f.value)}`).join(", ")}}`;
    default:
      return String(v.value);
  }
}

// ---------------------------------------------------------------------------------------------
// Validation (static checks before execution, spec section 5). A failed check means the response
// has no "data" at all, which is how clients tell a broken query from a failing field.
// ---------------------------------------------------------------------------------------------

/**
 * graphql-js stops at 100 errors too (its maxErrors option): past that, more errors help no one
 * and only cost CPU, so validation gives up with a final "Validation aborted" error.
 */
export const MAX_VALIDATION_ERRORS = 100;

/**
 * Upper bound on the checks validation repeats per operation. Every node of the document is checked
 * once, where it is written, so that part is bounded by the size of the body. Two checks have to
 * follow fragment spreads from each operation instead: which variables its fragments use (they must
 * be defined by that operation) and how many root fields a subscription selects. A document with
 * many operations that spread the same large fragment repeats that work per operation (450
 * operations × 60 variable uses is 27,000 steps), so those steps share this budget.
 */
export const MAX_VALIDATION_VISITS = 5000;

/** Thrown inside validate() to stop at once (error limit or budget reached); never escapes it. */
const VALIDATION_ABORTED = Symbol("validation aborted");

function compatible(varType: TypeRef, locType: TypeRef): boolean {
  if (locType.kind === "NON_NULL") return varType.kind === "NON_NULL" && compatible(varType.ofType, locType.ofType);
  if (varType.kind === "NON_NULL") return compatible(varType.ofType, locType);
  if (locType.kind === "LIST") return varType.kind === "LIST" && compatible(varType.ofType, locType.ofType);
  if (varType.kind === "LIST") return false;
  return varType.kind === "NAMED" && varType.name === locType.name;
}

/** A variable written in a definition, with the type its position expects. */
interface VariableUse {
  name: string;
  type: TypeRef;
  /** The argument has a schema default, so a nullable variable may feed a non-null position. */
  hasDefault: boolean;
  at: number;
}

/**
 * What walking one definition (an operation or a fragment) found that depends on the operation it
 * ends up in. Validation walks each definition once and checks these per operation afterwards.
 */
interface DefinitionUses {
  spreads: FragmentSpreadNode[];
  variables: VariableUse[];
}

export function validate<C>(schema: Schema<C>, doc: DocumentNode): GraphQLError[] {
  const errors: GraphQLError[] = [];
  const seen = new Set<string>();
  const err = (message: string, at: number) => {
    // Two operations spreading one fragment would report its variable mistakes twice; keep one.
    const key = `${at}:${message}`;
    if (seen.has(key)) return;
    seen.add(key);
    errors.push(new GraphQLError(message, { locations: [locate(doc, at)], extensions: { code: "GRAPHQL_VALIDATION_FAILED" } }));
    if (errors.length >= MAX_VALIDATION_ERRORS) {
      errors.push(
        new GraphQLError("Too many validation errors, error limit reached. Validation aborted.", {
          extensions: { code: "GRAPHQL_VALIDATION_FAILED" },
        }),
      );
      throw VALIDATION_ABORTED;
    }
  };
  let visits = 0;
  const visit = () => {
    if (++visits <= MAX_VALIDATION_VISITS) return;
    errors.push(
      new GraphQLError(
        `Query is too complex: more than ${MAX_VALIDATION_VISITS} fragment spreads and variable uses to check across its operations.`,
        { extensions: { code: "QUERY_TOO_COMPLEX" } },
      ),
    );
    throw VALIDATION_ABORTED;
  };

  const checkValue = (value: ValueNode, type: TypeRef, hasDefault: boolean, label: string, uses: DefinitionUses) => {
    if (value.kind === "Variable") {
      // Whether it is defined, and with a fitting type, depends on the operation: checked later.
      uses.variables.push({ name: value.name, type, hasDefault, at: value.at });
      return;
    }
    if (!isValidLiteral(schema, value, type)) err(`${label} has invalid value ${printValue(value)}. Expected type "${printType(type)}".`, value.at);
    if (value.kind === "List") for (const x of value.values) if (x.kind === "Variable") checkValue(x, type, false, label, uses);
  };

  const checkArgs = (defs: Record<string, ArgDef> | undefined, nodes: ArgumentNode[], owner: string, at: number, uses: DefinitionUses) => {
    const given = new Set<string>();
    for (const a of nodes) {
      if (given.has(a.name)) err(`There can be only one argument named "${a.name}".`, a.at);
      given.add(a.name);
      const d = defs && Object.hasOwn(defs, a.name) ? defs[a.name] : undefined;
      if (!d) {
        err(`Unknown argument "${a.name}" on ${owner}.`, a.at);
        continue;
      }
      checkValue(a.value, d.type, d.defaultValue !== undefined, `Argument "${a.name}"`, uses);
    }
    for (const [name, d] of Object.entries(defs ?? {})) {
      if (d.type.kind === "NON_NULL" && d.defaultValue === undefined && !given.has(name)) {
        err(`Argument "${name}" of type "${printType(d.type)}" is required on ${owner}, but it was not provided.`, at);
      }
    }
  };

  const checkDirectives = (dirs: DirectiveNode[], uses: DefinitionUses) => {
    if (dirs.length === 0) return;
    const names = new Set<string>();
    for (const d of dirs) {
      const def = DIRECTIVES.find((x) => x.name === d.name);
      if (!def) {
        err(`Unknown directive "@${d.name}".`, d.at);
        continue;
      }
      // Spec 5.7.3: @skip and @include are not repeatable.
      if (names.has(d.name)) err(`The directive "@${d.name}" can only be used once at this location.`, d.at);
      names.add(d.name);
      checkArgs(def.args, d.args, `directive "@${d.name}"`, d.at, uses);
    }
  };

  /**
   * Checks one selection set where it is written. A fragment spread is checked here (the fragment
   * exists and applies to this type) and recorded, but its body is not walked again: each fragment
   * definition is walked once on its own. So a fragment spread 1,500 times costs 1,500 lookups,
   * not 1,500 walks of its body.
   */
  const walk = (type: ObjectType<C>, selections: SelectionNode[], uses: DefinitionUses) => {
    for (const sel of selections) {
      checkDirectives(sel.directives, uses);
      if (sel.kind === "Field") {
        const def = getFieldDef(schema, type, sel.name);
        if (!def) {
          err(`Cannot query field "${sel.name}" on type "${type.name}".`, sel.at);
          continue;
        }
        checkArgs(def.args, sel.args, `field "${type.name}.${sel.name}"`, sel.at, uses);
        const named = schema.types.get(namedOf(def.type));
        if (named?.kind === "OBJECT") {
          if (!sel.selections) {
            err(`Field "${sel.name}" of type "${printType(def.type)}" must have a selection of subfields. Did you mean "${sel.name} { ... }"?`, sel.at);
          } else {
            walk(named, sel.selections, uses);
          }
        } else if (sel.selections) {
          err(`Field "${sel.name}" must not have a selection since type "${printType(def.type)}" has no subfields.`, sel.at);
        }
        continue;
      }
      // Fragments: with only object types (no interfaces or unions), a fragment applies only when
      // its type condition names the very type being selected.
      let target: NamedType<C> | undefined = type;
      if (sel.kind === "InlineFragment") {
        if (sel.typeCondition) {
          target = schema.types.get(sel.typeCondition);
          if (!target) {
            err(`Unknown type "${sel.typeCondition}".`, sel.at);
            continue;
          }
        }
      } else {
        const frag = doc.fragments.get(sel.name);
        if (!frag) {
          err(`Unknown fragment "${sel.name}".`, sel.at);
          continue;
        }
        uses.spreads.push(sel);
        target = schema.types.get(frag.typeCondition);
        if (target?.kind !== "OBJECT") continue; // already reported at the fragment definition
      }
      if (target.kind !== "OBJECT") {
        err(`Fragment cannot condition on non composite type "${target.name}".`, sel.at);
        continue;
      }
      if (target !== type) {
        err(`Fragment cannot be spread here as objects of type "${type.name}" can never be of type "${target.name}".`, sel.at);
        continue;
      }
      if (sel.kind === "InlineFragment") walk(type, sel.selections, uses);
    }
  };

  try {
    // Operation names: unique, and an anonymous operation must be the only one.
    const opNames = new Set<string>();
    for (const op of doc.operations) {
      if (!op.name && doc.operations.length > 1) err("This anonymous operation must be the only defined operation.", op.at);
      if (op.name) {
        if (opNames.has(op.name)) err(`There can be only one operation named "${op.name}".`, op.at);
        opNames.add(op.name);
      }
    }

    // Fragment definitions: unique names, a type condition that names an object type, and a body
    // that is valid for that type (walked here, once, whether or not anything spreads it).
    const fragmentUses = new Map<FragmentNode, DefinitionUses>();
    const fragNames = new Set<string>();
    for (const f of doc.fragmentList) {
      if (fragNames.has(f.name)) err(`There can be only one fragment named "${f.name}".`, f.at);
      fragNames.add(f.name);
      for (const d of f.directives) err(`Directive "@${d.name}" may not be used on FRAGMENT_DEFINITION.`, d.at);
      const uses: DefinitionUses = { spreads: [], variables: [] };
      fragmentUses.set(f, uses);
      const ty = schema.types.get(f.typeCondition);
      if (!ty) err(`Unknown type "${f.typeCondition}".`, f.at);
      else if (ty.kind !== "OBJECT") err(`Fragment "${f.name}" cannot condition on non composite type "${f.typeCondition}".`, f.at);
      else walk(ty, f.selections, uses);
    }
    // The fragment a spread names: the first definition with that name. Only spreads of defined
    // fragments are recorded, so the lookup always succeeds.
    const usesOf = (s: FragmentSpreadNode) => fragmentUses.get(doc.fragments.get(s.name)!)!;

    // Operations: variable definitions and the selection set, each walked once.
    const operations: { op: OperationNode; vars: Map<string, VariableDefinitionNode>; uses: DefinitionUses }[] = [];
    for (const op of doc.operations) {
      for (const d of op.directives) err(`Directive "@${d.name}" may not be used on ${op.operation.toUpperCase()}.`, d.at);
      const vars = new Map<string, VariableDefinitionNode>();
      for (const v of op.varDefs) {
        if (vars.has(v.name)) err(`There can be only one variable named "$${v.name}".`, v.at);
        vars.set(v.name, v);
        const ty = schema.types.get(namedOf(v.type));
        if (!ty) err(`Unknown type "${namedOf(v.type)}".`, v.at);
        else if (ty.kind === "OBJECT") err(`Variable "$${v.name}" cannot be non-input type "${printType(v.type)}".`, v.at);
        else if (v.defaultValue && !isValidLiteral(schema, v.defaultValue, v.type)) {
          err(`Variable "$${v.name}" of type "${printType(v.type)}" has invalid default value ${printValue(v.defaultValue)}.`, v.at);
        }
      }
      const root = op.operation === "query" ? schema.query : op.operation === "subscription" ? schema.subscription : undefined;
      if (!root) {
        err(`Schema is not configured to execute ${op.operation} operation.`, op.at);
        continue;
      }
      const uses: DefinitionUses = { spreads: [], variables: [] };
      walk(root, op.selections, uses);
      operations.push({ op, vars, uses });
    }

    // Spread cycles (spec 5.5.2.2), found before anything below follows spreads from one
    // definition into another: a depth-first search that enters each fragment once.
    const state = new Map<FragmentNode, "active" | "done">();
    const findCycles = (f: FragmentNode) => {
      state.set(f, "active");
      for (const s of fragmentUses.get(f)!.spreads) {
        const target = doc.fragments.get(s.name)!;
        const st = state.get(target);
        if (st === "active") err(`Cannot spread fragment "${s.name}" within itself.`, s.at);
        else if (st === undefined) findCycles(target);
      }
      state.set(f, "done");
    };
    for (const f of doc.fragments.values()) if (!state.has(f)) findCycles(f);

    // Per operation: every variable used in it or in any fragment it reaches (each fragment once,
    // so cycles and repeated spreads cost nothing extra) must be defined there with a fitting type.
    for (const { op, vars, uses } of operations) {
      const queue = [uses];
      const reached = new Set<DefinitionUses>(queue);
      for (let i = 0; i < queue.length; i++) {
        const u = queue[i]!;
        for (const v of u.variables) {
          visit();
          const def = vars.get(v.name);
          if (!def) {
            err(`Variable "$${v.name}" is not defined.`, v.at);
            continue;
          }
          // A nullable variable may feed a non-null position when either side has a default (spec 5.8.5).
          const loc = v.type.kind === "NON_NULL" && def.type.kind !== "NON_NULL" && (v.hasDefault || def.defaultValue) ? v.type.ofType : v.type;
          if (!compatible(def.type, loc)) {
            err(`Variable "$${v.name}" of type "${printType(def.type)}" used in position expecting type "${printType(v.type)}".`, v.at);
          }
        }
        for (const s of u.spreads) {
          visit();
          const next = usesOf(s);
          if (!reached.has(next)) {
            reached.add(next);
            queue.push(next);
          }
        }
      }

      if (op.operation === "subscription") {
        // Spec 5.2.3.1: a subscription selects exactly one root field, fragments expanded. Each
        // fragment is expanded once, like CollectFields at execution.
        const keys = new Set<string>();
        const expanded = new Set<string>();
        const collect = (sels: SelectionNode[]) => {
          for (const s of sels) {
            visit();
            if (s.kind === "Field") keys.add(s.alias ?? s.name);
            else if (s.kind === "InlineFragment") collect(s.selections);
            else if (!expanded.has(s.name)) {
              expanded.add(s.name);
              collect(doc.fragments.get(s.name)?.selections ?? []);
            }
          }
        };
        collect(op.selections);
        if (keys.size !== 1) {
          err(`${op.name ? `Subscription "${op.name}"` : "Anonymous Subscription"} must select only one top level field.`, op.at);
        }
      }
    }
  } catch (e) {
    if (e !== VALIDATION_ABORTED) throw e;
  }
  return errors;
}

// ---------------------------------------------------------------------------------------------
// Request preparation: everything that can fail before execution starts
// ---------------------------------------------------------------------------------------------

export interface GraphQLRequest {
  query: string;
  variables?: Record<string, unknown> | null;
  operationName?: string | null;
}

/** A document that parsed and validated, with its operation chosen and variables coerced. */
export interface Prepared {
  doc: DocumentNode;
  op: OperationNode;
  vars: Record<string, unknown>;
}

export function prepare<C>(schema: Schema<C>, req: GraphQLRequest): { prepared: Prepared } | { errors: GraphQLError[] } {
  let doc: DocumentNode;
  try {
    doc = parse(req.query);
  } catch (e) {
    if (e instanceof GraphQLError) return { errors: [e] };
    throw e;
  }
  const invalid = validate(schema, doc);
  if (invalid.length) return { errors: invalid };

  const name = req.operationName ?? undefined;
  const op = name === undefined ? (doc.operations.length === 1 ? doc.operations[0] : undefined) : doc.operations.find((o) => o.name === name);
  if (!op) {
    const message = name !== undefined ? `Unknown operation named "${name}".` : "Must provide operation name if query contains multiple operations.";
    return { errors: [new GraphQLError(message, { extensions: { code: "BAD_USER_INPUT" } })] };
  }

  // Variables (spec 6.1.2). The inputs come straight from the client's JSON body.
  const inputs = req.variables ?? {};
  const vars: Record<string, unknown> = Object.create(null);
  const errors: GraphQLError[] = [];
  const fail = (message: string, at: number) =>
    errors.push(new GraphQLError(message, { locations: [locate(doc, at)], extensions: { code: "BAD_USER_INPUT" } }));
  for (const d of op.varDefs) {
    const v = Object.hasOwn(inputs, d.name) ? inputs[d.name] : undefined;
    if (v === undefined) {
      if (d.defaultValue) vars[d.name] = valueFromAst(d.defaultValue, vars, d.type);
      else if (d.type.kind === "NON_NULL") fail(`Variable "$${d.name}" of required type "${printType(d.type)}" was not provided.`, d.at);
      continue;
    }
    const r = coerceInput(schema, v, d.type);
    if ("error" in r) fail(`Variable "$${d.name}" got invalid value ${JSON.stringify(v)}; ${r.error}`, d.at);
    else vars[d.name] = r.value;
  }
  if (errors.length) return { errors };
  return { prepared: { doc, op, vars } };
}

// ---------------------------------------------------------------------------------------------
// Execution (spec section 6). Resolvers are synchronous: every value in this mock is computed,
// never fetched, so there is no reason to pay for promises on every field.
// ---------------------------------------------------------------------------------------------

/**
 * Upper bound on objects in one response, counting every object (introspection, connections,
 * edges...). The schema layer keeps its own, tighter budget for data objects; this one stops
 * queries that are cheap per object but huge, such as deeply nested introspection.
 */
export const MAX_RESPONSE_OBJECTS = 3000;

/**
 * Upper bound on fields in one response: every response key of every object, aliases included, so
 * also on resolver calls. The object cap alone let one object repeat a cheap scalar under 1,500
 * aliases: measured, a 13.7 KB query of aliased introspection names answered 2.7 MB in ~78 ms.
 * GraphiQL's full introspection query of this schema needs 1,887 fields (and 449 objects).
 */
export const MAX_RESPONSE_FIELDS = 5000;

/**
 * Upper bound on field errors in one response. ?errors=partial fails every relation field, so one
 * aliased relation repeated 1,000 times on 25 users is 25,000 errors (measured before this cap:
 * 2.6 s and 5 MB). A legitimate query that spends the whole cost budget on relations reaches 125
 * (users(first: 25) with posts and orders, plus orders(first: 25) with user and item products).
 */
export const MAX_FIELD_ERRORS = 200;

export interface ExecutionResult {
  data?: Record<string, unknown> | null;
  errors?: GraphQLError[];
}

type Path = { prev: Path; key: PathKey } | undefined;
function pathArray(p: Path): PathKey[] {
  const out: PathKey[] = [];
  for (let q = p; q; q = q.prev) out.push(q.key);
  return out.reverse();
}

/** Thrown upward after a field error was recorded, so a non-null field nulls its parent instead. */
const NULL_BUBBLE = Symbol("null bubble");

interface Exec<C> {
  schema: Schema<C>;
  doc: DocumentNode;
  vars: Record<string, unknown>;
  ctx: C;
  errors: GraphQLError[];
  objects: number;
  fields: number;
}

function shouldInclude(dirs: DirectiveNode[], vars: Record<string, unknown>): boolean {
  for (const d of dirs) {
    const arg = d.args.find((a) => a.name === "if");
    const on = arg ? valueFromAst(arg.value, vars) === true : false;
    if (d.name === "skip" && on) return false;
    if (d.name === "include" && !on) return false;
  }
  return true;
}

/** CollectFields (spec 6.3.2): groups selections by response key, applying fragments and @skip/@include. */
function collectFields<C>(
  ex: Exec<C>,
  type: ObjectType<C>,
  selections: SelectionNode[],
  out = new Map<string, FieldNode[]>(),
  visited = new Set<string>(),
): Map<string, FieldNode[]> {
  for (const sel of selections) {
    if (sel.directives.length && !shouldInclude(sel.directives, ex.vars)) continue;
    if (sel.kind === "Field") {
      const key = sel.alias ?? sel.name;
      const group = out.get(key);
      if (group) group.push(sel);
      else out.set(key, [sel]);
    } else if (sel.kind === "InlineFragment") {
      if (!sel.typeCondition || sel.typeCondition === type.name) collectFields(ex, type, sel.selections, out, visited);
    } else if (!visited.has(sel.name)) {
      visited.add(sel.name);
      const frag = ex.doc.fragments.get(sel.name);
      if (frag && frag.typeCondition === type.name) collectFields(ex, type, frag.selections, out, visited);
    }
  }
  return out;
}

/** Argument values for a field: literal, variable or the schema default (validated earlier). */
function coerceArgs(defs: Record<string, ArgDef> | undefined, nodes: ArgumentNode[], vars: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (!defs) return out;
  for (const name in defs) {
    const d = defs[name]!;
    const node = nodes.find((a) => a.name === name);
    const missing = !node || (node.value.kind === "Variable" && !Object.hasOwn(vars, node.value.name));
    if (missing) {
      if (d.defaultValue !== undefined) out[name] = d.defaultValue;
      continue;
    }
    out[name] = valueFromAst(node.value, vars, d.type);
  }
  return out;
}

function serializeScalar(name: string, v: unknown): unknown {
  switch (name) {
    case "Int":
      if (typeof v === "number" && Number.isInteger(v) && Math.abs(v) <= INT_MAX) return v;
      break;
    case "Float":
      if (typeof v === "number" && Number.isFinite(v)) return v;
      break;
    case "Boolean":
      if (typeof v === "boolean") return v;
      break;
    case "String":
    case "ID":
      if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") return String(v);
      break;
  }
  throw new GraphQLError(`${name} cannot represent value: ${JSON.stringify(v)}`);
}

function executeSelection<C>(ex: Exec<C>, type: ObjectType<C>, selections: SelectionNode[], parent: unknown, path: Path) {
  // A plain {} (not Object.create(null), which V8 keeps in slow dictionary mode: measured 4x slower
  // to build and stringify). The one key a plain object mishandles is "__proto__", a legal alias:
  // assigning it would change the prototype, so that key alone is defined as an own property.
  const out: Record<string, unknown> = {};
  for (const [key, nodes] of collectFields(ex, type, selections)) {
    if (++ex.fields > MAX_RESPONSE_FIELDS) {
      throw new ExecutionAborted(`Query is too large: more than ${MAX_RESPONSE_FIELDS} fields in one response (aliases count).`, {
        extensions: { code: "QUERY_TOO_COMPLEX", limit: MAX_RESPONSE_FIELDS },
      });
    }
    const node = nodes[0]!;
    const value = node.name === "__typename" ? type.name : executeField(ex, type, getFieldDef(ex.schema, type, node.name)!, nodes, parent, { prev: path, key });
    if (key === "__proto__") Object.defineProperty(out, key, { value, enumerable: true, writable: true, configurable: true });
    else out[key] = value;
  }
  return out;
}

function executeField<C>(ex: Exec<C>, parentType: ObjectType<C>, def: FieldDef<C>, nodes: FieldNode[], parent: unknown, path: Path): unknown {
  try {
    const node = nodes[0]!;
    const value = def.resolve
      ? def.resolve(parent, coerceArgs(def.args, node.args, ex.vars), ex.ctx)
      : (parent as Record<string, unknown> | null)?.[node.name];
    return complete(ex, parentType, def.type, nodes, value, path);
  } catch (e) {
    return handleFieldError(ex, e, def.type, nodes, path);
  }
}

/**
 * Field error handling (spec 6.4.4): record the error once, then null this position if its type
 * is nullable, or rethrow so the nearest nullable parent becomes null.
 */
function handleFieldError<C>(ex: Exec<C>, e: unknown, type: TypeRef, nodes: FieldNode[], path: Path): null {
  if (e instanceof ExecutionAborted) throw e;
  if (e !== NULL_BUBBLE) {
    if (ex.errors.length >= MAX_FIELD_ERRORS) {
      throw new ExecutionAborted(`Query is too large: more than ${MAX_FIELD_ERRORS} field errors in one response.`, {
        extensions: { code: "QUERY_TOO_COMPLEX", limit: MAX_FIELD_ERRORS },
      });
    }
    let message = e instanceof GraphQLError ? e.message : "Unexpected error.";
    if (!(e instanceof GraphQLError)) console.error(e); // a bug in a resolver; keep internals out of the response
    if (message === "") message = "Unexpected error.";
    ex.errors.push(
      new GraphQLError(message, {
        locations: [locate(ex.doc, nodes[0]!.at)],
        path: pathArray(path),
        extensions: e instanceof GraphQLError ? e.extensions : { code: "INTERNAL_SERVER_ERROR" },
      }),
    );
  }
  if (type.kind === "NON_NULL") throw NULL_BUBBLE;
  return null;
}

function complete<C>(ex: Exec<C>, parentType: ObjectType<C>, type: TypeRef, nodes: FieldNode[], value: unknown, path: Path): unknown {
  if (value instanceof Error) throw value;
  if (type.kind === "NON_NULL") {
    const r = complete(ex, parentType, type.ofType, nodes, value, path);
    if (r === null) throw new GraphQLError(`Cannot return null for non-nullable field ${parentType.name}.${nodes[0]!.name}.`);
    return r;
  }
  if (value === null || value === undefined) return null;
  if (type.kind === "LIST") {
    if (!Array.isArray(value)) throw new GraphQLError(`Expected a list for field ${parentType.name}.${nodes[0]!.name}.`);
    const inner = type.ofType;
    return value.map((item, i) => {
      const itemPath = { prev: path, key: i };
      try {
        return complete(ex, parentType, inner, nodes, item, itemPath);
      } catch (e) {
        return handleFieldError(ex, e, inner, nodes, itemPath);
      }
    });
  }
  const named = ex.schema.types.get(type.name)!;
  if (named.kind === "SCALAR") return serializeScalar(named.name, value);
  if (named.kind === "ENUM") {
    if (typeof value === "string" && named.values.includes(value)) return value;
    throw new GraphQLError(`Enum "${named.name}" cannot represent value: ${JSON.stringify(value)}`);
  }
  if (++ex.objects > MAX_RESPONSE_OBJECTS) {
    throw new ExecutionAborted(`Query is too large: more than ${MAX_RESPONSE_OBJECTS} objects in one response.`, {
      extensions: { code: "QUERY_TOO_COMPLEX", limit: MAX_RESPONSE_OBJECTS },
    });
  }
  // The same response key can appear in several field nodes (via fragments); merge their selections.
  const sub = nodes.length === 1 ? nodes[0]!.selections! : nodes.flatMap((n) => n.selections ?? []);
  return executeSelection(ex, named, sub, value, path);
}

/** Runs a prepared query (or one subscription event, with the event as rootValue). */
export function execute<C>(schema: Schema<C>, p: Prepared, ctx: C, rootValue: unknown = {}): ExecutionResult {
  const root = p.op.operation === "subscription" ? schema.subscription! : schema.query;
  const ex: Exec<C> = { schema, doc: p.doc, vars: p.vars, ctx, errors: [], objects: 0, fields: 0 };
  let data: Record<string, unknown> | null;
  try {
    data = executeSelection(ex, root, p.op.selections, rootValue, undefined);
  } catch (e) {
    if (e instanceof ExecutionAborted) return { data: null, errors: [e] };
    if (e !== NULL_BUBBLE) throw e;
    data = null;
  }
  return ex.errors.length ? { data, errors: ex.errors } : { data };
}

/**
 * Starts a subscription (spec 6.2.3 CreateSourceEventStream): finds the single root field and
 * calls its subscribe(). Each event is then run with executeEvent().
 */
export function createSourceStream<C>(
  schema: Schema<C>,
  p: Prepared,
  ctx: C,
): { stream: SourceStream; fieldName: string } | { errors: GraphQLError[] } {
  const root = schema.subscription!;
  const ex: Exec<C> = { schema, doc: p.doc, vars: p.vars, ctx, errors: [], objects: 0, fields: 0 };
  const [key, nodes] = [...collectFields(ex, root, p.op.selections)][0] ?? [];
  const node = nodes?.[0];
  const def = node ? getFieldDef(schema, root, node.name) : undefined;
  if (!key || !node || !def?.subscribe) {
    return { errors: [new GraphQLError("A subscription must select one field of the Subscription type.", { extensions: { code: "GRAPHQL_VALIDATION_FAILED" } })] };
  }
  try {
    return { stream: def.subscribe(coerceArgs(def.args, node.args, p.vars), ctx), fieldName: node.name };
  } catch (e) {
    if (!(e instanceof GraphQLError)) throw e;
    return { errors: [new GraphQLError(e.message, { locations: [locate(p.doc, node.at)], path: [key], extensions: e.extensions })] };
  }
}

/** Runs the subscription's selection set for one event (spec 6.2.3 MapSourceToResponseEvent). */
export function executeEvent<C>(schema: Schema<C>, p: Prepared, ctx: C, fieldName: string, event: unknown): ExecutionResult {
  // The root field has no resolver, so the default one reads the event from rootValue[fieldName].
  return execute(schema, p, ctx, { [fieldName]: event });
}
