import { addedCustomerIds, findAddedCustomer, isBuiltIn } from "./customers";
import { machineId } from "./daily";
import { textNorm } from "./domain";
import type { DailyRow, DailyType, Product, Unit } from "./types";

/** Matches a document line to a product by name; "" when there is no single clear match. */
export function matchProduct(products: Product[], label: string, customer: string | null = null) {
  const t = textNorm(label);
  const candidates = products.filter((p) => !customer || p.customer === customer);
  const exact = candidates.filter(
    (p) => t === textNorm(p.name) || t === textNorm(p.name + " " + p.colour) || t === textNorm(p.id),
  );
  if (exact.length === 1) return exact[0].id;

  const matches = candidates.filter(
    (p) =>
      t.includes(textNorm(p.name)) ||
      (p.name === "PVC Tray Cupcake" && t.includes("cupcake")) ||
      (p.name === "Top Magic 50g" && t.includes("topmagic")) ||
      (p.name === "144g Premium Cookie" && t.includes("144") && t.includes("cookie")) ||
      // "Slice Cake 35g (10)": the bracketed count identifies the tray.
      (/^Slice Cake \(\d+\)$/.test(p.name) &&
        t.includes("slicecake") &&
        label.includes(p.name.slice("Slice Cake ".length))),
  );
  if (matches.length > 1) {
    const byColour = matches.filter(
      (p) => t.includes(p.colour.toLowerCase()) || (p.colour === "Amber" && t.includes("brown")),
    );
    if (byColour.length === 1) return byColour[0].id;
  }
  return matches.length === 1 ? matches[0].id : "";
}

const CUSTOMER_PATTERNS: [RegExp, string][] = [
  [/\b(?:anmol|unmol|unmold|anm[o0]l)\b/, "anmol"],
  [/\b(?:raja|udyog|rajaudyog)\b/, "raja"],
  [/\b(?:tek|tech)\s*(?:foods?)?\b/, "tek"],
];

export function scanCustomer(products: Product[], line: string) {
  const added = findAddedCustomer(addedCustomerIds(products), line);
  if (added) return added;
  const s = line.toLowerCase();
  const found = CUSTOMER_PATTERNS.filter(([pattern]) => pattern.test(s));
  return found.length === 1 ? found[0][1] : "";
}

/** Product wording seen in handwritten lists -> possible product IDs. The first match wins. */
const FAMILIES: [RegExp, string[]][] = [
  [/\b(?:dough\s?nuts?|do\s?nuts?)\b/, ["A-DON", "R-DON"]],
  [/\b(?:bar\s?cake|bark\s?cake)\b/, ["A-BCA", "A-BCC"]],
  [/\btop\s?magic\b/, ["A-TOP"]],
  [/\b(?:144\s*(?:g|gm|grams?)?|premium)\s*(?:premium\s*)?cookies?\b/, ["A-COO"]],
  [/\bcup\s?cake\b/, ["T-CUP", "R-CUP"]],
  [/\bslice\s?cake\s*(?:bracket\s*)?30\b/, ["T-S30"]],
  [/\bslice\s?cake\s*(?:bracket\s*)?10\b/, ["T-S10"]],
  [/\bslice\s?cake\b/, ["R-SLI", "T-S30", "T-S10"]],
  [/\bswiss\s?roll\b/, ["R-SWI"]],
  [/\bcream\s?roll\b/, ["R-CRE"]],
  [/\bcream\s?loaf\b/, ["R-LOA"]],
  [/\bchoco\s?love\b/, ["R-CHO"]],
  [/\bmuffins?\b/, ["R-MUF"]],
  [/\bvita\s?(?:marie|mary)\b/, ["R-VIT"]],
  [/\bbig\s?b\b/, ["R-BIG"]],
  [/\bcookies?\b/, ["R-COO", "A-COO"]],
];
const COOKIE_IDS = ["R-COO", "A-COO"];

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Identifies the product mentioned in free text, using the enclosing section's customer. */
export function scanProduct(products: Product[], text: string, customerContext = "") {
  const words = ` ${text.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()} `;
  const clean = textNorm(text);
  const customer = scanCustomer(products, text);
  const colour = /\b(?:amber|brown|brn)\b/i.test(text)
    ? "Amber"
    : /\b(?:clear|transparent)\b/i.test(text)
      ? "Clear"
      : "";
  const spec = text.match(/\b(\d{3})\s*(?:mm)?\s*[x×/\-]\s*(\d{2,3})\s*(?:microns?|mic)?\b/i);
  const matchesSpec = (p: Product) =>
    String(p.width) === spec![1] && String(p.micron) === spec![2];
  const family = FAMILIES.find(([pattern]) => pattern.test(words))?.[1];

  // Exact product code or future product name. Never match a partial roll number.
  const byCode = products.filter((p) =>
    new RegExp(`(^|[^a-z0-9])${escapeRegExp(p.id)}([^a-z0-9]|$)`, "i").test(text),
  );
  const named = (p: Product) => {
    const name = textNorm(p.name);
    return name.length >= 4 && clean.includes(name) && !COOKIE_IDS.includes(p.id);
  };
  let candidates = byCode.length
    ? byCode
    : family
      ? products.filter((p) => family.includes(p.id) || (!isBuiltIn(p.customer) && named(p)))
      : products.filter(named);
  const recognized = byCode.length > 0 || !!family || candidates.length > 0 || !!spec;

  if (spec) candidates = (candidates.length ? candidates : products).filter(matchesSpec);
  if (customer) {
    candidates = candidates.filter((p) => p.customer === customer);
  } else if (customerContext && !isBuiltIn(customerContext)) {
    // Never credit an added customer's rows to someone else's similar product.
    candidates = candidates.filter((p) => p.customer === customerContext);
  } else if (candidates.length > 1 && customerContext) {
    const inContext = candidates.filter((p) => p.customer === customerContext);
    if (inContext.length) candidates = inContext;
  }
  if (colour) candidates = candidates.filter((p) => p.colour === colour);

  return {
    pid: candidates.length === 1 ? candidates[0].id : "",
    recognized,
    customer,
    candidates: candidates.map((p) => p.id),
    evidence: byCode.length ? "Product code" : spec ? "Sheet specification" : "Product name",
  };
}

const MACHINE = /\b(?:machine|m\s*\/\s*c|mc|m)\s*(?:no\.?|#|:|-)?\s*([1-5])\b/i;
const MACHINE_PREFIX = /\b(?:machine|m\s*\/\s*c|mc|m)\s*(?:no\.?|#|:|-)?\s*[1-5]\b[\s:|,;-]*/i;
const TOTAL_OR_DATE = /^(?:grand\s+total|sub\s*total|total|date|page|shift)\b/i;
const COLUMN_TITLES =
  /^(?:s\.?\s*no\.?|sr\.?\s*no\.?|roll\s*(?:no\.?|number)|product(?:\s*name)?|weight)(?:[\s|,;]+(?:roll|weight|number|no\.?|product|customer|qty|quantity|kg|kgs|cartons?|pcs|pieces|sheet|machine|name|spec))+[\s|,;:.-]*$/i;
const SINGLE_TITLE =
  /^(?:roll\s*(?:no\.?|number)|weight|qty|quantity|product|customer|s\.?\s*no\.?)\s*[:.-]?$/i;
const SPEC_HEADING =
  /(?:\d{3}\s*(?:mm)?\s*[x×/\-]\s*\d{2,3}\s*(?:microns?|mic)?|\(\s*(?:10|30)\s*\))\s*[:;-]?$/i;
const TRAILING_QTY =
  /([0-9][0-9,]*(?:\.\d+)?)\s*(kg|kgs|kilograms?|pcs|pieces|cartons?|ctns?\.?|boxes|box|nos\.?)?\s*$/i;
const INLINE_QTY =
  /(?<![A-Za-z0-9._/-])([0-9][0-9,]*(?:\.\d+)?)\s*(kg|kgs|kilograms?|pcs|pieces|cartons?|ctns?\.?|boxes|box|nos\.?)\b/gi;
const INLINE_NUMBER = /(?<![A-Za-z0-9._/-])([0-9][0-9,]*(?:\.\d+)?)(?![A-Za-z0-9._/-])/g;
const TRAILING_ROLL_ID =
  /(?:^|[\s,;|:])(?:roll\s*(?:no\.?|number|#)?\s*[:#-]?\s*)?([A-Za-z0-9][A-Za-z0-9._\/-]*)\s*$/i;

const trimEnd = (s: string) => s.trim().replace(/[\s,;:|\-]+$/, "");
const trimStart = (s: string) => s.trim().replace(/^[\s,;:|\-]+/, "");

function writtenUnit(unit: string, fallback: Unit): Unit {
  if (/^(kg|kgs|kilogram)/.test(unit)) return "kg";
  if (/^(pcs|piece|nos)/.test(unit)) return "pcs";
  if (/^(box|carton|ctn)/.test(unit)) return "boxes";
  return fallback;
}

export interface ParsedList {
  rows: DailyRow[];
  skipped: string[];
  headings: string[];
}

/**
 * Turns the text of a forming page ("roll") or packaging list ("pack") into review rows.
 * Product, customer and machine names on their own line apply to the rows beneath them.
 */
export function parseDailyText(
  products: Product[],
  text: string,
  type: DailyType,
  defaultProduct = "",
  defaultUnit: Unit = "boxes",
): ParsedList {
  const rows: DailyRow[] = [];
  const skipped: string[] = [];
  const headings: string[] = [];
  const scan = (s: string) => scanProduct(products, s, context.customer);
  const context = { product: "", customer: "", section: "", machine: "", ambiguous: false };
  const resetSection = () => {
    context.product = "";
    context.section = "";
    context.ambiguous = false;
  };

  for (const original of text.split(/\r?\n/)) {
    let line = original.trim();
    if (!line) continue;
    if (TOTAL_OR_DATE.test(line) || COLUMN_TITLES.test(line)) {
      headings.push(line);
      continue;
    }

    const machine = line.match(MACHINE);
    if (machine) {
      context.machine = `M${machine[1]}`;
      context.customer = "";
      resetSection();
      line = line.replace(MACHINE_PREFIX, "").trim();
      if (!line) {
        headings.push(original);
        continue;
      }
    }

    // Find the quantity: normally last on the line, but some layouts put the product after it.
    // Never treat digits embedded in a product code or a roll ID as weight.
    let match: RegExpMatchArray | null = null;
    let inline: RegExpMatchArray | undefined;
    if (!SPEC_HEADING.test(line)) {
      match = line.match(TRAILING_QTY);
      const tail = (m: RegExpMatchArray) => line.slice(m.index! + m[0].length).trim();
      inline = [...line.matchAll(INLINE_QTY)].findLast((m) => tail(m));
      if (!inline && !match) {
        inline = [...line.matchAll(INLINE_NUMBER)].findLast(
          (m) => tail(m) && scan(tail(m)).recognized && !/^\s*[x×/]/.test(tail(m)),
        );
      }
      if (inline) match = inline;
    }

    // A product or customer written by itself is a heading, not a quantity row.
    if (!match) {
      const detected = scan(line);
      const customer = scanCustomer(products, line);
      if (customer) {
        context.customer = customer;
        resetSection();
      }
      if (detected.recognized) {
        context.product = detected.pid;
        context.section = line;
        context.ambiguous = !detected.pid;
        const product = products.find((p) => p.id === detected.pid);
        if (product) context.customer = product.customer;
        headings.push(original);
      } else if (customer || SINGLE_TITLE.test(line)) {
        headings.push(original);
      } else {
        skipped.push(original);
      }
      continue;
    }

    const qty = Number(match[1].replaceAll(",", ""));
    const before = trimEnd(line.slice(0, match.index));
    const after = inline ? trimStart(line.slice(match.index! + match[0].length)) : "";
    const prefix = [before, after].filter(Boolean).join(" ");
    if (!Number.isFinite(qty) || qty <= 0) {
      skipped.push(original);
      continue;
    }

    let ref = prefix;
    let label = prefix;
    let unit: Unit;
    if (type === "roll") {
      unit = "kg";
      // The last field is the roll ID; an explicit label or section supplies the product.
      const source = inline && scan(after).recognized && before ? before : prefix;
      const id = source.match(TRAILING_ROLL_ID);
      if (id) {
        ref = id[1];
        label = [trimEnd(source.slice(0, id.index)), source === before ? after : ""]
          .filter(Boolean)
          .join(" ");
      } else {
        ref = "";
      }
      // If the final word is the product name, a roll number was omitted; surface it for review.
      if (scan(prefix).recognized && !scan(label).recognized && !/\d/.test(ref)) {
        label = prefix;
        ref = "";
      }
      if (/^\s*\d{1,3}\s*$/.test(label)) label = ""; // just a serial number
    } else {
      unit = writtenUnit(match[2]?.toLowerCase() ?? "", defaultUnit);
    }

    const detected = scan(label);
    let product = "";
    let evidence = "Needs product";
    if (detected.recognized) {
      // A recognized section can disambiguate a shortened name (e.g. "Donut")
      // only when that section itself is among the matching candidates.
      const fromSection =
        !detected.customer && context.product && detected.candidates.includes(context.product)
          ? context.product
          : "";
      product = detected.pid || fromSection;
      evidence = detected.pid
        ? detected.evidence
        : fromSection
          ? "Product + section"
          : "Ambiguous product";
    } else if (context.product) {
      product = context.product;
      evidence = "Product heading";
    } else if (!context.ambiguous && defaultProduct) {
      product = defaultProduct;
      evidence = "Optional fallback";
    }
    if (type === "roll" && !ref && !label) {
      skipped.push(original);
      continue;
    }
    rows.push({
      product,
      ref,
      qty,
      unit,
      machine: machineId(context.machine),
      source: "roll",
      original,
      heading: context.section,
      evidence,
    });
  }
  return { rows, skipped, headings };
}
