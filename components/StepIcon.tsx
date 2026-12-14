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
  SOURCE: { text: "text-[#0D5C46]", bg: "bg-[#E6F2EE]", border: "border-[#BCE3D6]" },
  CLEAN: { text: "text-cyan-800", bg: "bg-cyan-50", border: "border-cyan-200" },
  VALIDATE: { text: "text-teal-800", bg: "bg-teal-50", border: "border-teal-200" },
  TRANSFORM: { text: "text-[#8F5B14]", bg: "bg-[#FCF5E3]", border: "border-[#EAD096]" },
  JOIN: { text: "text-indigo-800", bg: "bg-indigo-50", border: "border-indigo-200" },
  FILTER: { text: "text-blue-800", bg: "bg-blue-50", border: "border-blue-200" },
  CATEGORIZE: { text: "text-pink-800", bg: "bg-pink-50", border: "border-pink-200" },
  AGGREGATE: { text: "text-[#9E472A]", bg: "bg-[#FDF0EB]", border: "border-[#F3CEBF]" },
  SORT: { text: "text-sky-800", bg: "bg-sky-50", border: "border-sky-200" },
  PIVOT: { text: "text-purple-800", bg: "bg-purple-50", border: "border-purple-200" },
  ANOMALY_DETECT: { text: "text-[#B42318]", bg: "bg-[#FEF3F2]", border: "border-[#FECDCA]" },
  OUTPUT: { text: "text-[#8F5B14]", bg: "bg-[#FCF5E3]", border: "border-[#EAD096]" },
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
  let badgeStyle = "text-[#57534A] bg-[#F4F0E8] border-[#EAE5DA]";

  if (upperLayer === "BRONZE") {
    badgeStyle = "text-[#9E472A] bg-[#FDF0EB] border-[#F3CEBF]";
  } else if (upperLayer === "SILVER") {
    badgeStyle = "text-[#3F4E63] bg-[#EEF2F6] border-[#CFD8E3]";
  } else if (upperLayer === "GOLD") {
    badgeStyle = "text-[#8F5B14] bg-[#FCF5E3] border-[#EAD096]";
  }

  return (
    <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] font-mono border ${badgeStyle}`}>
      {upperLayer && <span className="font-semibold tracking-wider">{upperLayer}</span>}
      {upperLayer && table && <span className="text-[#6E685C]">/</span>}
      {table && <span className="text-[#1C1B18]">{table}</span>}
    </span>
  );
}
