import {
  Database,
  Sparkles,
  CheckCheck,
  Cpu,
  GitMerge,
  Filter,
  Tags,
  Layers,
  ArrowUpDown,
  TableProperties,
  Activity,
  Upload,
  Workflow,
  Calendar,
  ShieldCheck,
  LineChart,
  BarChart3,
  Trophy,
  CircleDot,
  Wrench,
  type LucideIcon,
} from "lucide-react";

export const STEP_ICON_MAP: Record<string, LucideIcon> = {
  SOURCE: Database,
  CLEAN: Sparkles,
  VALIDATE: CheckCheck,
  TRANSFORM: Cpu,
  JOIN: GitMerge,
  FILTER: Filter,
  CATEGORIZE: Tags,
  AGGREGATE: Layers,
  SORT: ArrowUpDown,
  PIVOT: TableProperties,
  ANOMALY_DETECT: Activity,
  OUTPUT: Upload,
};

export const STEP_COLOR_MAP: Record<string, { text: string; bg: string; border: string }> = {
  SOURCE: { text: "text-emerald-400", bg: "bg-emerald-500/10", border: "border-emerald-500/20" },
  CLEAN: { text: "text-cyan-400", bg: "bg-cyan-500/10", border: "border-cyan-500/20" },
  VALIDATE: { text: "text-teal-400", bg: "bg-teal-500/10", border: "border-teal-500/20" },
  TRANSFORM: { text: "text-amber-400", bg: "bg-amber-500/10", border: "border-amber-500/20" },
  JOIN: { text: "text-indigo-400", bg: "bg-indigo-500/10", border: "border-indigo-500/20" },
  FILTER: { text: "text-blue-400", bg: "bg-blue-500/10", border: "border-blue-500/20" },
  CATEGORIZE: { text: "text-pink-400", bg: "bg-pink-500/10", border: "border-pink-500/20" },
  AGGREGATE: { text: "text-orange-400", bg: "bg-orange-500/10", border: "border-orange-500/20" },
  SORT: { text: "text-sky-400", bg: "bg-sky-500/10", border: "border-sky-500/20" },
  PIVOT: { text: "text-purple-400", bg: "bg-purple-500/10", border: "border-purple-500/20" },
  ANOMALY_DETECT: { text: "text-rose-400", bg: "bg-rose-500/10", border: "border-rose-500/20" },
  OUTPUT: { text: "text-(--gold-400)", bg: "bg-(--gold-dim)", border: "border-[rgba(212,168,83,0.3)]" },
};

interface StepIconProps {
  type: string;
  size?: number;
  className?: string;
}

export function StepIcon({ type, size = 16, className = "" }: StepIconProps) {
  const Icon = STEP_ICON_MAP[type.toUpperCase()] || Workflow;
  return <Icon size={size} className={className} strokeWidth={1.75} />;
}

export const GOAL_ICON_MAP: Record<string, LucideIcon> = {
  clean: Sparkles,
  "monthly-report": Calendar,
  validate: ShieldCheck,
  "dashboard-ready": LineChart,
};

export function GoalIcon({ goalId, size = 28, className = "" }: { goalId: string; size?: number; className?: string }) {
  const Icon = GOAL_ICON_MAP[goalId] || Sparkles;
  return <Icon size={size} className={className} strokeWidth={1.75} />;
}

export const TEMPLATE_ICON_MAP: Record<string, LucideIcon> = {
  "raw-bronze": CircleDot,
  "quick-clean": Sparkles,
  aggregation: Layers,
  medallion: Trophy,
  "full-etl": Workflow,
  "join-enrich": GitMerge,
  "gold-monthly": Calendar,
  "gold-top10": Trophy,
  "gold-status": BarChart3,
  "gold-kpi": LineChart,
  "ml-anomaly": Activity,
};

export function TemplateIcon({ templateId, size = 20, className = "" }: { templateId: string; size?: number; className?: string }) {
  const Icon = TEMPLATE_ICON_MAP[templateId] || Workflow;
  return <Icon size={size} className={className} strokeWidth={1.75} />;
}

export function MedallionLayerBadge({ layer, table }: { layer?: string | null; table?: string | null }) {
  if (!layer && !table) return null;

  const upperLayer = (layer || "").toUpperCase();
  let badgeStyle = "text-(--text-secondary) bg-(--bg-elevated) border-(--border-subtle)";

  if (upperLayer === "BRONZE") {
    badgeStyle = "text-(--clay-400) bg-(--clay-dim) border-[rgba(196,114,79,0.3)]";
  } else if (upperLayer === "SILVER") {
    badgeStyle = "text-slate-300 bg-slate-500/10 border-slate-500/25";
  } else if (upperLayer === "GOLD") {
    badgeStyle = "text-(--gold-400) bg-(--gold-dim) border-[rgba(212,168,83,0.3)]";
  }

  return (
    <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] font-mono border ${badgeStyle}`}>
      {upperLayer && <span className="font-semibold tracking-wider">{upperLayer}</span>}
      {upperLayer && table && <span className="text-(--text-muted)">/</span>}
      {table && <span className="text-(--text-primary)">{table}</span>}
    </span>
  );
}
