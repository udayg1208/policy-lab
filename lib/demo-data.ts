/** Fictional demo data for "Kestrel Robotics". Every vendor and person here is invented. */
import type { PolicyRulesInput, TransactionInput, Category } from "@/lib/engine/schema";

export const DEMO_COMPANY = "Kestrel Robotics";

/** Small seeded generator (mulberry32), so the demo dataset is identical on every install. */
function random(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Pattern = [vendor: string, category: Category, department: string, min: number, max: number, weight: number];
const PATTERNS: Pattern[] = [
  ["Stratus Compute", "Cloud Services", "Engineering", 38000, 260000, 6],
  ["Lattice Observability", "Cloud Services", "Engineering", 12000, 64000, 3],
  ["Codeforge", "Software", "Engineering", 4200, 48000, 5],
  ["Bolt & Bearing Supply", "Hardware", "Engineering", 2500, 92000, 6],
  ["Servo Dynamics India", "Hardware", "Engineering", 18000, 340000, 3],
  ["Adwave Media", "Advertising", "Marketing", 15000, 280000, 6],
  ["Brightpath Creative", "Professional Services", "Marketing", 22000, 150000, 3],
  ["Palette Studio", "Software", "Marketing", 1800, 12500, 3],
  ["Festoon Events", "Advertising", "Marketing", 35000, 220000, 2],
  ["QuickGifts Online", "Gift Cards", "Marketing", 2000, 30000, 2],
  ["Skylark Airways", "Travel", "Sales", 5200, 48000, 7],
  ["Harbour House Hotels", "Travel", "Sales", 6800, 58000, 5],
  ["Cabbie", "Travel", "Sales", 240, 2600, 6],
  ["The Copper Kettle", "Meals & Entertainment", "Sales", 900, 18500, 6],
  ["Closeline CRM", "Software", "Sales", 9500, 76000, 2],
  ["QuickGifts Online", "Gift Cards", "Sales", 1500, 24000, 2],
  ["Metro Freight Lines", "Other", "Operations", 7500, 88000, 5],
  ["Paper & Post", "Office Supplies", "Operations", 350, 9800, 5],
  ["CityGrid Power", "Utilities", "Operations", 42000, 96000, 3],
  ["Nimbus Traders", "Hardware", "Operations", 12000, 110000, 2],
  ["Ledgerline Advisory", "Professional Services", "Finance", 25000, 180000, 3],
  ["Skillbridge Academy", "Training", "People", 4500, 65000, 4],
  ["The Copper Kettle", "Meals & Entertainment", "People", 2200, 32000, 3],
];
const STAFF: Record<string, string[]> = {
  Engineering: ["Asha Raman", "Dev Khurana", "Ishaan Pillai", "Meera Joshi"],
  Marketing: ["Tara Bedi", "Rohan Saxena"],
  Sales: ["Kabir Anand", "Nisha Varghese", "Farah Qureshi"],
  Operations: ["Vikram Shetty", "Leela Menon"],
  Finance: ["Anita Deshmukh"],
  People: ["Sameer Kulkarni"],
};

function generate(prefix: string, from: string, days: number, count: number, seed: number): TransactionInput[] {
  const next = random(seed);
  const totalWeight = PATTERNS.reduce((s, p) => s + p[5], 0);
  const start = Date.parse(`${from}T00:00:00Z`);
  const list = Array.from({ length: count }, () => {
    let roll = next() * totalWeight;
    const [vendor, category, department, min, max] = PATTERNS.find((p) => (roll -= p[5]) < 0) ?? PATTERNS[0];
    // Skewed towards the low end, as real card spend is.
    const raw = min + (max - min) * next() ** 3.2;
    const amount = raw > 20000 ? Math.round(raw / 50) * 50 : Math.round(raw);
    const staff = STAFF[department];
    const date = new Date(start + Math.floor(next() * days) * 86_400_000).toISOString().slice(0, 10);
    return { date, vendor, category, department, employee: staff[Math.floor(next() * staff.length)], amount };
  });
  return list.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)).map((t, i) => ({ reference: `${prefix}-${String(i + 1).padStart(4, "0")}`, ...t }));
}

/** Hand-placed rows that sit exactly on, or just over, the demo policy limits. */
const EDGE_CASES: Omit<TransactionInput, "reference">[] = [
  { date: "2026-09-28", vendor: "Codeforge", category: "Software", department: "Engineering", employee: "Asha Raman", amount: 25000 },
  { date: "2026-09-28", vendor: "Codeforge", category: "Software", department: "Engineering", employee: "Asha Raman", amount: 25000.01 },
  { date: "2026-09-29", vendor: "Ledgerline Advisory", category: "Professional Services", department: "Finance", employee: "Anita Deshmukh", amount: 100000 },
  { date: "2026-09-29", vendor: "Servo Dynamics India", category: "Hardware", department: "Engineering", employee: "Dev Khurana", amount: 500000 },
  { date: "2026-09-30", vendor: "Servo Dynamics India", category: "Hardware", department: "Engineering", employee: "Dev Khurana", amount: 512500 },
  { date: "2026-09-30", vendor: "NIMBUS TRADERS.", category: "Hardware", department: "Operations", employee: "Leela Menon", amount: 640 },
];

export const DEMO_DATASETS = [
  {
    name: "Q3 2026 company card spend",
    description: "Fictional July to September 2026 transactions across six departments, including rows that sit exactly on policy limits.",
    isDefault: true,
    transactions: [
      ...generate("KR-Q3", "2026-07-01", 89, 174, 2026),
      ...EDGE_CASES.map((t, i) => ({ reference: `KR-Q3-${String(175 + i).padStart(4, "0")}`, ...t })),
    ],
  },
  {
    name: "October 2026 card spend",
    description: "Fictional October 2026 transactions, for checking a policy against a second period.",
    isDefault: false,
    transactions: generate("KR-OCT", "2026-10-01", 31, 72, 77),
  },
];

export const DEMO_POLICIES: { key: string; name: string; department: string; description: string; rules: PolicyRulesInput }[] = [
  {
    key: "company",
    name: "Company-wide card policy",
    department: "All departments",
    description: "Baseline limits for every company card.",
    rules: {
      approval_thresholds: [{ above: 25000, approver: "Department head" }, { above: 100000, approver: "CFO" }],
      hard_limit: 500000,
      restricted_vendors: ["Nimbus Traders"],
      category_rules: [{ category: "Gift Cards", action: "block", above: null }],
    },
  },
  {
    key: "marketing",
    name: "Marketing campaign spend",
    department: "Marketing",
    description: "Keeps campaign spend moving while larger media buys get a second look.",
    rules: {
      approval_thresholds: [{ above: 75000, approver: "Marketing director" }],
      hard_limit: 250000,
      restricted_vendors: ["QuickGifts Online"],
      category_rules: [{ category: "Professional Services", action: "require_approval", above: 40000, approver: "Finance manager" }],
    },
  },
  {
    key: "travel",
    name: "Sales travel and meals",
    department: "Sales",
    description: "Travel and client meals for the sales team.",
    rules: {
      approval_thresholds: [{ above: 30000, approver: "Sales director" }],
      hard_limit: 150000,
      restricted_vendors: [],
      category_rules: [
        { category: "Meals & Entertainment", action: "require_approval", above: 5000, approver: "Finance manager" },
        { category: "Meals & Entertainment", action: "block", above: 15000 },
        { category: "Gift Cards", action: "block", above: null },
      ],
    },
  },
  {
    key: "cloud",
    name: "Engineering cloud and tools",
    department: "Engineering",
    description: "Cloud, software and lab hardware for engineering.",
    rules: {
      approval_thresholds: [{ above: 50000, approver: "Engineering manager" }, { above: 200000, approver: "CTO" }],
      hard_limit: 400000,
      restricted_vendors: [],
      category_rules: [],
    },
  },
];
