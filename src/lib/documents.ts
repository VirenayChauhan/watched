/**
 * Synthetic documents for the demo workstation.
 *
 * Everything here is generated, obviously fake, and watermarked with a canary
 * token so a leaked screenshot could be traced to a specific session render.
 */

export type DocumentKind = "payroll" | "medical";

export interface PayrollLine {
  label: string;
  value: string;
  emphasis?: boolean;
}

export interface DemoDocument {
  kind: DocumentKind;
  title: string;
  subtitle: string;
  classification: string;
  canary: string;
  generatedAt: string;
  fields: { label: string; value: string }[];
  lines: PayrollLine[];
  notes: string[];
}

function seeded(seed: string) {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return () => {
    hash ^= hash << 13;
    hash ^= hash >>> 17;
    hash ^= hash << 5;
    return ((hash >>> 0) % 100000) / 100000;
  };
}

function canaryToken(seed: string) {
  const alphabet = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
  const rand = seeded(seed);
  const pick = (n: number) =>
    Array.from({ length: n }, () => alphabet[Math.floor(rand() * alphabet.length)]).join("");
  return `WC-${pick(4)}-${pick(4)}`;
}

function money(value: number) {
  return value.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  });
}

export function buildPayrollDocument(seed = "payroll"): DemoDocument {
  const rand = seeded(seed);
  const base = 184000 + Math.round(rand() * 60000);
  const bonus = Math.round(base * (0.12 + rand() * 0.1));
  const equity = Math.round(32000 + rand() * 18000);
  const gross = base / 12 + bonus / 12 + equity / 12;
  const tax = gross * 0.318;
  const retirement = gross * 0.06;
  const net = gross - tax - retirement;

  return {
    kind: "payroll",
    title: "Payroll statement — Q4",
    subtitle: "Northwind Labs, Inc. · HR / Finance",
    classification: "CONFIDENTIAL · HR ONLY",
    canary: canaryToken(seed),
    generatedAt: new Date().toISOString(),
    fields: [
      { label: "Employee", value: "Alex Mercer · Staff Privacy Engineer" },
      { label: "Employee ID", value: "NW-4481-A" },
      { label: "Pay period", value: "Nov 1 – Nov 30" },
      { label: "Cost centre", value: "ENG-PRIV-02" },
      { label: "Bank", value: "•••• 4471 (Chase)" },
      { label: "Status", value: "Awaiting approval · 2 of 3 signatures" },
    ],
    lines: [
      { label: "Base salary (annualised)", value: money(base) },
      { label: "Performance bonus", value: money(bonus) },
      { label: "Equity vesting (RSU)", value: money(equity) },
      { label: "Gross this period", value: money(gross), emphasis: true },
      { label: "Federal + state withholding", value: `-${money(tax)}` },
      { label: "401(k) contribution", value: `-${money(retirement)}` },
      { label: "Net deposit", value: money(net), emphasis: true },
    ],
    notes: [
      "Compensation review is in progress — do not circulate before the board packet lands.",
      "Two colleagues in this open-plan row are in the same comp band. A shoulder-surfer here is a real-world information leak.",
    ],
  };
}

export function buildMedicalDocument(seed = "medical"): DemoDocument {
  const rand = seeded(seed);
  const mrn = 480000 + Math.round(rand() * 90000);

  return {
    kind: "medical",
    title: "Clinical summary — intake",
    subtitle: "Riverside Family Health · Patient portal",
    classification: "PHI · HIPAA RESTRICTED",
    canary: canaryToken(seed),
    generatedAt: new Date().toISOString(),
    fields: [
      { label: "Patient", value: "Jordan Vale" },
      { label: "DOB", value: "1989-04-17 · 36y" },
      { label: "MRN", value: String(mrn) },
      { label: "Payer", value: "Meridian Health · PPO Gold" },
      { label: "Attending", value: "Dr. R. Okonkwo" },
      { label: "Visit", value: "Follow-up · 16 Nov" },
    ],
    lines: [
      { label: "Primary", value: "Type 2 diabetes (E11.9)" },
      { label: "Secondary", value: "Hypertension (I10), GAD (F41.1)" },
      { label: "Current meds", value: "Metformin 1000mg · Lisinopril 10mg" },
      { label: "Labs", value: "HbA1c 7.4% (↑ from 6.9%)", emphasis: true },
      { label: "Allergies", value: "Penicillin (rash)" },
      { label: "Plan", value: "Titrate metformin, repeat panel in 12 weeks" },
    ],
    notes: [
      "Patient requested that this summary not be discussed at the front desk.",
      "Reading this in a café is the exact scenario this screen is built for.",
    ],
  };
}

export function buildDocument(kind: DocumentKind, seed: string): DemoDocument {
  return kind === "medical" ? buildMedicalDocument(seed) : buildPayrollDocument(seed);
}
