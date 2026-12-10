import {
  BookOpenText,
  Bot,
  CalendarDays,
  ChartNoAxesCombined,
  FlaskConical,
  House,
  MessagesSquare,
  PieChart,
  Settings,
  Users,
  type LucideIcon,
} from "lucide-react";

export type NavItem = {
  label: string;
  href: string;
  icon: LucideIcon;
  /** Si el módulo todavía no está construido: en qué fase llega. */
  phase?: number;
};

export type NavGroup = { label: string; items: NavItem[] };

export const NAV: NavGroup[] = [
  {
    label: "Trading",
    items: [
      { label: "Inicio", href: "/", icon: House },
      { label: "Journal", href: "/journal", icon: BookOpenText, phase: 2 },
      { label: "Calendario", href: "/calendario", icon: CalendarDays, phase: 4 },
    ],
  },
  {
    label: "Análisis",
    items: [
      { label: "Analytics", href: "/analytics", icon: ChartNoAxesCombined, phase: 4 },
      { label: "Portafolio", href: "/portafolio", icon: PieChart, phase: 5 },
      { label: "Backtesting", href: "/backtesting", icon: FlaskConical, phase: 7 },
      { label: "Analista IA", href: "/analista", icon: Bot, phase: 8 },
    ],
  },
  {
    label: "Grupo",
    items: [
      { label: "Miembros", href: "/grupo", icon: Users },
      { label: "Comunidad", href: "/comunidad", icon: MessagesSquare, phase: 6 },
    ],
  },
];

export const SETTINGS_ITEM: NavItem = { label: "Configuración", href: "/configuracion", icon: Settings };
