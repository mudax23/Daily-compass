import * as React from "react";
import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  addMinutes,
  differenceInMinutes,
  endOfDay,
  format,
  isAfter,
  isBefore,
  isSameDay,
  parse,
  startOfDay,
} from "date-fns";
import {
  BookOpen,
  Brain,
  CalendarClock,
  CheckCircle2,
  ChevronRight,
  Church,
  Clock,
  Flame,
  GraduationCap,
  HeartHandshake,
  LayoutDashboard,
  Moon,
  Plus,
  RefreshCw,
  ScrollText,
  Settings,
  Sparkles,
  Target,
  TrendingUp,
} from "lucide-react";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { toast } from "sonner";

type PillarId =
  | "faith"
  | "study"
  | "university"
  | "forex"
  | "health"
  | "rest"
  | "review";

type DayKey = "Mon" | "Tue" | "Wed" | "Thu" | "Fri" | "Sat" | "Sun";

type ActivityType =
  | "study"
  | "church"
  | "university"
  | "forex"
  | "review"
  | "rest"
  | "ml"
  | "micro";

type Activity = {
  id: string;
  title: string;
  type: ActivityType;
  pillar: PillarId;
  start: string; // HH:mm
  end: string; // HH:mm
  microTasks?: { id: string; title: string; minutes: number }[];
  notes?: string;
};

type DayPlan = {
  key: DayKey;
  label: string;
  mode: "Standard" | "Growth Day" | "Reset Day";
  themeTitle: string;
  themeBody: string;
  activities: Activity[];
};

type CompletionMap = Record<string, boolean>;

type ReflectionEntry = {
  dateISO: string;
  wins: string;
  learned: string;
  next: string;
};

const PILLARS: Record<
  PillarId,
  { label: string; icon: React.ComponentType<{ className?: string }>; color: string }
> = {
  faith: { label: "Faith", icon: Church, color: "bg-[hsl(268_82%_60%/.12)] text-[hsl(268_82%_64%)]" },
  study: { label: "Deep Study", icon: BookOpen, color: "bg-[hsl(24_95%_58%/.12)] text-[hsl(24_95%_58%)]" },
  university: {
    label: "University",
    icon: GraduationCap,
    color: "bg-[hsl(170_72%_42%/.12)] text-[hsl(170_72%_52%)]",
  },
  forex: { label: "Forex", icon: TrendingUp, color: "bg-[hsl(54_90%_65%/.14)] text-[hsl(54_90%_65%)]" },
  health: { label: "Health", icon: HeartHandshake, color: "bg-[hsl(340_82%_55%/.12)] text-[hsl(340_82%_64%)]" },
  rest: { label: "Rest", icon: Moon, color: "bg-[hsl(240_5%_30%/.10)] text-[hsl(240_5%_65%)]" },
  review: { label: "Review", icon: ScrollText, color: "bg-[hsl(240_5%_20%/.12)] text-[hsl(0_0%_98%)]" },
};

function uid(prefix: string) {
  return `${prefix}_${Math.random().toString(16).slice(2)}_${Date.now().toString(16)}`;
}

function dayKeyFromDate(d: Date): DayKey {
  const n = d.getDay();
  // 0 Sun ... 6 Sat
  if (n === 0) return "Sun";
  if (n === 1) return "Mon";
  if (n === 2) return "Tue";
  if (n === 3) return "Wed";
  if (n === 4) return "Thu";
  if (n === 5) return "Fri";
  return "Sat";
}

function minutesSinceStartOfDay(now: Date) {
  return differenceInMinutes(now, startOfDay(now));
}

function timeToMinutesHHmm(t: string) {
  const parsed = parse(t, "HH:mm", new Date());
  return differenceInMinutes(parsed, startOfDay(parsed));
}

function clamp(n: number, min: number, max: number) {
  return Math.max(min, Math.min(max, n));
}

function formatShortTime(t: string) {
  const parsed = parse(t, "HH:mm", new Date());
  return format(parsed, "h:mm a");
}

function isInWindow(nowMin: number, startMin: number, endMin: number) {
  return nowMin >= startMin && nowMin < endMin;
}

function getNextActivity(plan: DayPlan, nowMin: number) {
  const sorted = [...plan.activities].sort(
    (a, b) => timeToMinutesHHmm(a.start) - timeToMinutesHHmm(b.start),
  );
  const current = sorted.find((a) => {
    const s = timeToMinutesHHmm(a.start);
    const e = timeToMinutesHHmm(a.end);
    return isInWindow(nowMin, s, e);
  });

  if (current) return { kind: "current" as const, activity: current };

  const next = sorted.find((a) => timeToMinutesHHmm(a.start) > nowMin);
  if (next) return { kind: "next" as const, activity: next };

  return { kind: "done" as const, activity: sorted[sorted.length - 1] };
}

function computeConsistency(plan: DayPlan, completion: CompletionMap) {
  const total = plan.activities.length;
  const done = plan.activities.filter((a) => completion[a.id]).length;
  const score = total === 0 ? 0 : Math.round((done / total) * 100);
  return { total, done, score };
}

function computeStreak(history: Record<string, boolean>) {
  // history: dateISO -> metDailyTarget
  const today = startOfDay(new Date());
  let streak = 0;

  for (let i = 0; i < 365; i++) {
    const d = addMinutes(today, -i * 24 * 60);
    const key = format(d, "yyyy-MM-dd");
    if (history[key]) streak += 1;
    else break;
  }

  return streak;
}

function defaultWeek(): Record<DayKey, DayPlan> {
  // NOTE: This is a preloaded default structure; users can edit in Settings tab.
  return {
    Mon: {
      key: "Mon",
      label: "Monday",
      mode: "Standard",
      themeTitle: "Dignity is kept in the small obediences.",
      themeBody:
        "Today, win the first block. Your dignity isn’t a feeling—it’s your practiced alignment with what you said matters.",
      activities: [
        {
          id: "mon_study_early",
          title: "Early Deep Study",
          type: "study",
          pillar: "study",
          start: "05:30",
          end: "07:00",
          microTasks: [
            { id: "m1", title: "Open notes + write 3 bullets", minutes: 3 },
            { id: "m2", title: "Review last session summary", minutes: 5 },
          ],
        },
        { id: "mon_church", title: "Church / Devotion", type: "church", pillar: "faith", start: "07:10", end: "08:00" },
        { id: "mon_uni", title: "University", type: "university", pillar: "university", start: "09:00", end: "15:00" },
        { id: "mon_ml", title: "Machine Learning Study", type: "ml", pillar: "study", start: "16:30", end: "18:00" },
        { id: "mon_forex", title: "Forex Practice", type: "forex", pillar: "forex", start: "19:00", end: "20:00" },
        { id: "mon_rest", title: "Wind-down + Rest", type: "rest", pillar: "rest", start: "21:30", end: "22:30" },
      ],
    },
    Tue: {
      key: "Tue",
      label: "Tuesday",
      mode: "Standard",
      themeTitle: "Consistency beats intensity.",
      themeBody:
        "Show up with calm precision. You don’t need a heroic mood—you need a clean start and an honest finish.",
      activities: [
        { id: "tue_study_early", title: "Early Deep Study", type: "study", pillar: "study", start: "05:30", end: "07:00" },
        { id: "tue_uni", title: "University", type: "university", pillar: "university", start: "09:00", end: "15:00" },
        { id: "tue_forex", title: "Forex Practice", type: "forex", pillar: "forex", start: "17:30", end: "18:30" },
        { id: "tue_review", title: "Daily Review", type: "review", pillar: "review", start: "20:30", end: "21:00" },
        { id: "tue_rest", title: "Rest", type: "rest", pillar: "rest", start: "21:30", end: "22:30" },
      ],
    },
    Wed: {
      key: "Wed",
      label: "Wednesday",
      mode: "Standard",
      themeTitle: "A lighter day can still be a faithful day.",
      themeBody:
        "Do the essentials with dignity. Protect your energy: fewer tasks, done cleanly, is still discipline.",
      activities: [
        { id: "wed_study", title: "Morning Study (Light)", type: "study", pillar: "study", start: "06:00", end: "07:00" },
        { id: "wed_church", title: "Church / Fellowship", type: "church", pillar: "faith", start: "18:00", end: "19:30" },
        { id: "wed_rest", title: "Early Rest", type: "rest", pillar: "rest", start: "21:00", end: "22:30" },
      ],
    },
    Thu: {
      key: "Thu",
      label: "Thursday",
      mode: "Standard",
      themeTitle: "Be the kind of person who keeps appointments with yourself.",
      themeBody:
        "Treat your timetable like a promise. A promise kept is confidence built.",
      activities: [
        { id: "thu_study", title: "Early Deep Study", type: "study", pillar: "study", start: "05:30", end: "07:00" },
        { id: "thu_uni", title: "University", type: "university", pillar: "university", start: "09:00", end: "15:00" },
        { id: "thu_ml", title: "Machine Learning", type: "ml", pillar: "study", start: "16:30", end: "18:00" },
        { id: "thu_forex", title: "Forex Practice", type: "forex", pillar: "forex", start: "19:00", end: "20:00" },
        { id: "thu_rest", title: "Rest", type: "rest", pillar: "rest", start: "21:30", end: "22:30" },
      ],
    },
    Fri: {
      key: "Fri",
      label: "Friday",
      mode: "Standard",
      themeTitle: "Close loops. Don’t carry clutter into the weekend.",
      themeBody:
        "A short review restores dignity. Name what worked, name what didn’t, and choose the next best step.",
      activities: [
        { id: "fri_study", title: "Early Deep Study", type: "study", pillar: "study", start: "05:30", end: "07:00" },
        { id: "fri_uni", title: "University", type: "university", pillar: "university", start: "09:00", end: "15:00" },
        { id: "fri_weekly_review", title: "Weekly Review (Prep)", type: "review", pillar: "review", start: "19:30", end: "20:30" },
        { id: "fri_rest", title: "Rest", type: "rest", pillar: "rest", start: "21:30", end: "22:30" },
      ],
    },
    Sat: {
      key: "Sat",
      label: "Saturday",
      mode: "Growth Day",
      themeTitle: "Growth Day: build the person you admire.",
      themeBody:
        "Today is for deliberate practice. Choose depth over noise. Leave the day proud of your effort.",
      activities: [
        { id: "sat_study", title: "Growth Block: Deep Work", type: "study", pillar: "study", start: "07:00", end: "09:00" },
        { id: "sat_forex", title: "Forex: Backtest + Journal", type: "forex", pillar: "forex", start: "10:00", end: "11:30" },
        { id: "sat_ml", title: "Machine Learning: Project", type: "ml", pillar: "study", start: "14:00", end: "16:00" },
        { id: "sat_health", title: "Health: Walk / Stretch", type: "micro", pillar: "health", start: "17:30", end: "18:00" },
        { id: "sat_rest", title: "Rest + Social", type: "rest", pillar: "rest", start: "20:30", end: "22:30" },
      ],
    },
    Sun: {
      key: "Sun",
      label: "Sunday",
      mode: "Reset Day",
      themeTitle: "Reset Day: peace is a discipline too.",
      themeBody:
        "Restore your mind. Clean your environment. Decide your next week. Dignity looks like gentle order.",
      activities: [
        { id: "sun_church", title: "Church", type: "church", pillar: "faith", start: "08:00", end: "11:00" },
        { id: "sun_reset", title: "Reset: Plan + Prepare", type: "review", pillar: "review", start: "16:00", end: "17:00" },
        { id: "sun_reflect", title: "Weekly Reflection", type: "review", pillar: "review", start: "19:30", end: "20:15" },
        { id: "sun_rest", title: "Early Rest", type: "rest", pillar: "rest", start: "21:00", end: "22:30" },
      ],
    },
  };
}

function typeIcon(t: ActivityType) {
  switch (t) {
    case "church":
      return Church;
    case "university":
      return GraduationCap;
    case "forex":
      return TrendingUp;
    case "review":
      return ScrollText;
    case "rest":
      return Moon;
    case "ml":
      return Brain;
    case "micro":
      return Target;
    default:
      return BookOpen;
  }
}

function useNudges(plan: DayPlan, completion: CompletionMap) {
  const [nudge, setNudge] = useState<null | { title: string; body: string; kind: "info" | "success" }>(null);

  useEffect(() => {
    let lastKey = "";

    const interval = window.setInterval(() => {
      const now = new Date();
      const nowMin = minutesSinceStartOfDay(now);

      const next = getNextActivity(plan, nowMin);
      if (!next.activity) return;

      const s = timeToMinutesHHmm(next.activity.start);
      const e = timeToMinutesHHmm(next.activity.end);

      const beforeMin = s - nowMin;
      const duringMin = e - nowMin;

      const baseKey = `${format(now, "yyyy-MM-dd")}_${next.activity.id}`;

      // Pre-nudge: 10 minutes before
      if (next.kind === "next" && beforeMin <= 10 && beforeMin >= 9) {
        const k = `${baseKey}_pre10`;
        if (k !== lastKey) {
          lastKey = k;
          setNudge({
            title: "On deck",
            body: `${next.activity.title} starts in ~10 minutes. Set up your space and begin with a 2-minute warm-up.`,
            kind: "info",
          });
        }
        return;
      }

      // Start nudge
      if (next.kind === "current" && nowMin - s <= 1) {
        const k = `${baseKey}_start`;
        if (k !== lastKey) {
          lastKey = k;
          setNudge({
            title: "Start clean",
            body: `Begin ${next.activity.title}. One small honest step first — then momentum.`,
            kind: "info",
          });
        }
        return;
      }

      // Mid nudge
      if (next.kind === "current" && duringMin <= 15 && duringMin >= 14) {
        const k = `${baseKey}_mid15`;
        if (k !== lastKey) {
          lastKey = k;
          setNudge({
            title: "Stay with it",
            body: `15 minutes left in ${next.activity.title}. Finish strong — dignity is finishing.`,
            kind: "info",
          });
        }
        return;
      }

      // Completion congrats (when user marks complete)
      if (completion[next.activity.id]) {
        const k = `${baseKey}_done`;
        if (k !== lastKey) {
          lastKey = k;
          setNudge({
            title: "Good.",
            body: `You kept the appointment. That’s how streaks are built.`,
            kind: "success",
          });
        }
      }
    }, 2500);

    return () => window.clearInterval(interval);
  }, [plan, completion]);

  return { nudge, clear: () => setNudge(null) };
}

function streakBadge(streak: number) {
  if (streak >= 14) return { label: `${streak} day streak`, tone: "bg-[hsl(24_95%_58%/.14)] text-[hsl(24_95%_58%)]" };
  if (streak >= 7) return { label: `${streak} day streak`, tone: "bg-[hsl(54_90%_65%/.14)] text-[hsl(54_90%_65%)]" };
  if (streak >= 3) return { label: `${streak} day streak`, tone: "bg-[hsl(340_82%_55%/.14)] text-[hsl(340_82%_64%)]" };
  return { label: `${streak} day streak`, tone: "bg-secondary/50 text-muted-foreground" };
}

type GoalCategory = "Learning" | "Finance" | "Health" | "Spiritual" | "Projects";
type GoalInterval = "daily" | "weekly" | "monthly" | "3-6 months";

type Goal = {
  id: string;
  title: string;
  category: GoalCategory;
  interval: GoalInterval;
  targetValue: number;
  currentValue: number;
  unit: string;
  deadline: string;
  streak: number;
  lastCheckIn?: string;
};

const GOAL_CATEGORIES: Record<GoalCategory, { icon: React.ComponentType<{ className?: string }>; color: string }> = {
  Learning: { icon: BookOpen, color: "bg-[hsl(24_95%_58%/.12)] text-[hsl(24_95%_58%)]" },
  Finance: { icon: TrendingUp, color: "bg-[hsl(54_90%_65%/.14)] text-[hsl(54_90%_65%)]" },
  Health: { icon: HeartHandshake, color: "bg-[hsl(340_82%_55%/.12)] text-[hsl(340_82%_64%)]" },
  Spiritual: { icon: Church, color: "bg-[hsl(268_82%_60%/.12)] text-[hsl(268_82%_64%)]" },
  Projects: { icon: Target, color: "bg-[hsl(170_72%_42%/.12)] text-[hsl(170_72%_52%)]" },
};

export default function Dashboard() {
  const today = useMemo(() => startOfDay(new Date()), []);
  const [selectedDate, setSelectedDate] = useState<Date>(today);

  const [goals, setGoals] = useState<Goal[]>([
    {
      id: "goal_1",
      title: "Master Forex Risk Management",
      category: "Finance",
      interval: "monthly",
      targetValue: 1000,
      currentValue: 450,
      unit: "USD Saved",
      deadline: "2026-06-01",
      streak: 3,
    },
    {
      id: "goal_2",
      title: "Daily ML Paper Reading",
      category: "Learning",
      interval: "daily",
      targetValue: 30,
      currentValue: 12,
      unit: "Papers",
      deadline: "2026-03-01",
      streak: 12,
    }
  ]);

  const [newGoalOpen, setNewGoalOpen] = useState(false);
  const [newGoal, setNewGoal] = useState<Partial<Goal>>({
    category: "Learning",
    interval: "weekly",
    targetValue: 100,
    currentValue: 0,
    unit: "%",
  });

  const handleCheckIn = (goalId: string, amount: number) => {
    setGoals(prev => prev.map(g => {
      if (g.id === goalId) {
        const nextVal = Math.min(g.targetValue, g.currentValue + amount);
        return {
          ...g,
          currentValue: nextVal,
          streak: g.streak + 1,
          lastCheckIn: new Date().toISOString()
        };
      }
      return g;
    }));
    toast("Check-in logged", { description: "Progress updated and streak maintained." });
  };

  const [week, setWeek] = useState<Record<DayKey, DayPlan>>(() => defaultWeek());

  const selectedDayKey = dayKeyFromDate(selectedDate);
  const plan = week[selectedDayKey];

  const dateKey = format(selectedDate, "yyyy-MM-dd");
  const [completionByDate, setCompletionByDate] = useState<Record<string, CompletionMap>>({});
  const completion = completionByDate[dateKey] ?? {};

  const { total, done, score } = useMemo(() => computeConsistency(plan, completion), [plan, completion]);

  const [dailyTarget, setDailyTarget] = useState<number>(3);
  const [dailyTargetMetHistory, setDailyTargetMetHistory] = useState<Record<string, boolean>>({});

  useEffect(() => {
    const met = done >= dailyTarget && total > 0;
    setDailyTargetMetHistory((prev) => ({ ...prev, [dateKey]: met }));
  }, [dateKey, done, dailyTarget, total]);

  const streak = useMemo(() => computeStreak(dailyTargetMetHistory), [dailyTargetMetHistory]);
  const streakUI = useMemo(() => streakBadge(streak), [streak]);

  const nowMin = minutesSinceStartOfDay(new Date());
  const nextActivity = useMemo(() => getNextActivity(plan, nowMin), [plan, nowMin]);

  const { nudge, clear } = useNudges(plan, completion);

  const [reflectionByDate, setReflectionByDate] = useState<Record<string, ReflectionEntry>>({});

  const reflection = reflectionByDate[dateKey] ?? {
    dateISO: dateKey,
    wins: "",
    learned: "",
    next: "",
  };

  const weekRangeLabel = useMemo(() => {
    const start = startOfDay(selectedDate);
    const end = endOfDay(selectedDate);
    return `${format(start, "EEE, MMM d")} • ${format(end, "yyyy")}`;
  }, [selectedDate]);

  const [aiEnabled, setAiEnabled] = useState(false);
  const [aiKey, setAiKey] = useState("");

  const [editOpen, setEditOpen] = useState(false);
  const [editDraft, setEditDraft] = useState<DayPlan>(() => structuredClone(plan));

  useEffect(() => {
    setEditDraft(structuredClone(plan));
  }, [plan]);

  function setComplete(id: string, value: boolean) {
    setCompletionByDate((prev) => {
      const cur = prev[dateKey] ?? {};
      return { ...prev, [dateKey]: { ...cur, [id]: value } };
    });
  }

  function addMicroTask() {
    const base = plan.activities.find((a) => a.type === "study" || a.type === "ml") ?? plan.activities[0];
    if (!base) return;

    const microId = uid("micro");
    const startMin = clamp(minutesSinceStartOfDay(new Date()), 0, 24 * 60 - 6);
    const start = format(addMinutes(startOfDay(new Date()), startMin), "HH:mm");
    const end = format(addMinutes(startOfDay(new Date()), startMin + 5), "HH:mm");

    const micro: Activity = {
      id: microId,
      title: "Micro-task (5 min)",
      type: "micro",
      pillar: base.pillar,
      start,
      end,
      microTasks: [
        { id: uid("mt"), title: "Do the smallest next step", minutes: 5 },
      ],
    };

    setWeek((prev) => {
      const next = { ...prev };
      next[selectedDayKey] = { ...plan, activities: [micro, ...plan.activities] };
      return next;
    });

    toast("Micro-task added", { description: "2–5 minutes. Get the win, then return to the plan." });
  }

  async function maybeGenerateTheme() {
    if (!aiEnabled || !aiKey.trim()) {
      toast("AI themes are off", {
        description: "This mockup can’t call external AI from the backend. You can still edit themes manually in Settings.",
      });
      return;
    }

    toast("AI theme placeholder", {
      description: "In a full app, this would generate today’s theme using your key. For now: edit the theme text in Settings.",
    });
  }

  const headerTitle = "Mentor Companion";

  return (
    <div className="min-h-screen pb-10 safe-bottom">
      <div className="mx-auto max-w-4xl px-4 py-4 md:px-6 md:py-8">
        <div className="mb-6 flex flex-col gap-4">
          <div className="grain">
            <div className="flex items-center justify-between">
              <div className="pill" data-testid="badge-app-mode">
                <LayoutDashboard className="h-3 w-3" />
                <span className="text-foreground">{plan.mode}</span>
              </div>
              <div className="flex items-center gap-2">
                <div className={cn("inline-flex items-center gap-1.5 rounded-full border bg-card px-2.5 py-1 text-[11px]", "card-glow")}> 
                  <Flame className="h-3 w-3 text-[hsl(24_95%_58%)]" />
                  <span className="font-bold text-foreground" data-testid="text-streak-count">{streak}</span>
                </div>
              </div>
            </div>
            <h1
              className="mt-3 font-serif text-2xl leading-tight tracking-tight md:text-3xl"
              data-testid="text-title"
            >
              {headerTitle}
            </h1>
          </div>

          <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center sm:justify-end">
            <Button
              variant="secondary"
              size="sm"
              className="rounded-full h-9 text-xs"
              onClick={() => setNewGoalOpen(true)}
              data-testid="button-open-goals"
            >
              <Target className="mr-1.5 h-3.5 w-3.5" />
              New Goal
            </Button>

            <Button
              variant="secondary"
              size="sm"
              className="rounded-full h-9 text-xs"
              onClick={addMicroTask}
              data-testid="button-add-micro"
            >
              <Plus className="mr-1.5 h-3.5 w-3.5" />
              Micro-task
            </Button>
            
            <Dialog open={editOpen} onOpenChange={setEditOpen}>
              <DialogTrigger asChild>
                <Button size="sm" className="rounded-full h-9 text-xs col-span-2 sm:col-span-1" data-testid="button-open-settings">
                  <Settings className="mr-1.5 h-3.5 w-3.5" />
                  Settings
                </Button>
              </DialogTrigger>
              <DialogContent className="max-w-2xl w-[95vw] max-h-[90vh] overflow-y-auto">
                <DialogHeader>
                  <DialogTitle className="font-serif" data-testid="text-settings-title">Plan settings</DialogTitle>
                </DialogHeader>

                <Tabs defaultValue="schedule" className="w-full" data-testid="tabs-settings">
                  <TabsList className="grid w-full grid-cols-3" data-testid="tabslist-settings">
                    <TabsTrigger value="schedule" data-testid="tab-schedule">Schedule</TabsTrigger>
                    <TabsTrigger value="theme" data-testid="tab-theme">Theme</TabsTrigger>
                    <TabsTrigger value="nudges" data-testid="tab-nudges">Nudges</TabsTrigger>
                  </TabsList>

                  <TabsContent value="schedule" className="mt-4" data-testid="tabcontent-schedule">
                    <div className="rounded-xl border bg-card p-4" data-testid="card-edit-schedule">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="text-sm font-medium" data-testid="text-edit-day">Edit: {plan.label}</p>
                          <p className="mt-1 text-sm text-muted-foreground" data-testid="text-edit-hint">
                            Update times and titles. This is a recurring weekly plan (mocked in-memory for now).
                          </p>
                        </div>
                        <Badge variant="secondary" className="rounded-full" data-testid="badge-edit-mode">
                          {plan.mode}
                        </Badge>
                      </div>

                      <div className="mt-4 grid gap-3">
                        {editDraft.activities
                          .slice()
                          .sort((a, b) => timeToMinutesHHmm(a.start) - timeToMinutesHHmm(b.start))
                          .map((a) => {
                            const Icon = typeIcon(a.type);
                            return (
                              <div
                                key={a.id}
                                className="grid grid-cols-12 items-center gap-2 rounded-lg border bg-background/60 p-2"
                                data-testid={`row-edit-activity-${a.id}`}
                              >
                                <div className="col-span-12 flex items-center gap-2 sm:col-span-5">
                                  <div className={cn("grid h-9 w-9 place-items-center rounded-lg", PILLARS[a.pillar].color)}>
                                    <Icon className="h-4 w-4" />
                                  </div>
                                  <Input
                                    value={a.title}
                                    onChange={(e) =>
                                      setEditDraft((prev) => ({
                                        ...prev,
                                        activities: prev.activities.map((x) => (x.id === a.id ? { ...x, title: e.target.value } : x)),
                                      }))
                                    }
                                    data-testid={`input-activity-title-${a.id}`}
                                  />
                                </div>
                                <div className="col-span-6 sm:col-span-3">
                                  <Input
                                    value={a.start}
                                    onChange={(e) =>
                                      setEditDraft((prev) => ({
                                        ...prev,
                                        activities: prev.activities.map((x) => (x.id === a.id ? { ...x, start: e.target.value } : x)),
                                      }))
                                    }
                                    placeholder="HH:mm"
                                    data-testid={`input-activity-start-${a.id}`}
                                  />
                                </div>
                                <div className="col-span-6 sm:col-span-3">
                                  <Input
                                    value={a.end}
                                    onChange={(e) =>
                                      setEditDraft((prev) => ({
                                        ...prev,
                                        activities: prev.activities.map((x) => (x.id === a.id ? { ...x, end: e.target.value } : x)),
                                      }))
                                    }
                                    placeholder="HH:mm"
                                    data-testid={`input-activity-end-${a.id}`}
                                  />
                                </div>
                                <div className="col-span-12 sm:col-span-1">
                                  <Button
                                    variant="ghost"
                                    className="w-full"
                                    onClick={() =>
                                      setEditDraft((prev) => ({
                                        ...prev,
                                        activities: prev.activities.filter((x) => x.id !== a.id),
                                      }))
                                    }
                                    data-testid={`button-delete-activity-${a.id}`}
                                  >
                                    <RefreshCw className="h-4 w-4" />
                                  </Button>
                                </div>
                              </div>
                            );
                          })}
                      </div>

                      <div className="mt-4 flex flex-wrap items-center gap-2">
                        <Button
                          variant="secondary"
                          onClick={() =>
                            setEditDraft((prev) => ({
                              ...prev,
                              activities: [
                                ...prev.activities,
                                {
                                  id: uid("a"),
                                  title: "New block",
                                  type: "study",
                                  pillar: "study",
                                  start: "12:00",
                                  end: "12:30",
                                },
                              ],
                            }))
                          }
                          data-testid="button-add-activity"
                        >
                          <Plus className="mr-2 h-4 w-4" />
                          Add activity
                        </Button>
                        <div className="pill" data-testid="badge-recurring">
                          <CalendarClock className="h-3.5 w-3.5" />
                          Recurring weekly plan
                        </div>
                      </div>
                    </div>
                  </TabsContent>

                  <TabsContent value="theme" className="mt-4" data-testid="tabcontent-theme">
                    <div className="rounded-xl border bg-card p-4" data-testid="card-edit-theme">
                      <p className="text-sm font-medium" data-testid="text-theme-edit-label">Theme of the Day</p>
                      <p className="mt-1 text-sm text-muted-foreground" data-testid="text-theme-edit-hint">
                        Keep it short, dignity- and values-based, aligned with your pillars.
                      </p>
                      <div className="mt-3 grid gap-3">
                        <Input
                          value={editDraft.themeTitle}
                          onChange={(e) => setEditDraft((p) => ({ ...p, themeTitle: e.target.value }))}
                          data-testid="input-theme-title"
                        />
                        <Textarea
                          value={editDraft.themeBody}
                          onChange={(e) => setEditDraft((p) => ({ ...p, themeBody: e.target.value }))}
                          className="min-h-[120px]"
                          data-testid="textarea-theme-body"
                        />
                      </div>

                      <Separator className="my-4" />

                      <div className="grid gap-3 md:grid-cols-2">
                        <div className="rounded-lg border bg-background/60 p-3" data-testid="card-ai-theme">
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <Sparkles className="h-4 w-4 text-[hsl(268_82%_60%)]" />
                              <p className="text-sm font-medium" data-testid="text-ai-title">Optional AI theme</p>
                            </div>
                            <Switch checked={aiEnabled} onCheckedChange={setAiEnabled} data-testid="switch-ai-enabled" />
                          </div>
                          <p className="mt-1 text-xs text-muted-foreground" data-testid="text-ai-hint">
                            This prototype can’t securely call external AI yet. Keep your key private.
                          </p>
                          <Input
                            value={aiKey}
                            onChange={(e) => setAiKey(e.target.value)}
                            placeholder="Your AI key (not recommended in prototypes)"
                            className="mt-3"
                            data-testid="input-ai-key"
                          />
                          <Button
                            className="mt-3 w-full"
                            variant="secondary"
                            onClick={maybeGenerateTheme}
                            data-testid="button-generate-theme"
                          >
                            Generate theme (mock)
                          </Button>
                        </div>

                        <div className="rounded-lg border bg-background/60 p-3" data-testid="card-daily-target">
                          <p className="text-sm font-medium" data-testid="text-target-title">Daily target</p>
                          <p className="mt-1 text-xs text-muted-foreground" data-testid="text-target-hint">
                            Your streak increases when you complete at least this many blocks in a day.
                          </p>
                          <div className="mt-3 flex items-center gap-2">
                            <Button
                              variant="secondary"
                              className="h-9 w-9 rounded-full p-0"
                              onClick={() => setDailyTarget((v) => clamp(v - 1, 1, 10))}
                              data-testid="button-target-minus"
                            >
                              -
                            </Button>
                            <div
                              className="flex h-9 flex-1 items-center justify-center rounded-lg border bg-card"
                              data-testid="text-target-value"
                            >
                              {dailyTarget} blocks
                            </div>
                            <Button
                              variant="secondary"
                              className="h-9 w-9 rounded-full p-0"
                              onClick={() => setDailyTarget((v) => clamp(v + 1, 1, 10))}
                              data-testid="button-target-plus"
                            >
                              +
                            </Button>
                          </div>
                        </div>
                      </div>
                    </div>
                  </TabsContent>

                  <TabsContent value="nudges" className="mt-4" data-testid="tabcontent-nudges">
                    <div className="rounded-xl border bg-card p-4" data-testid="card-nudges">
                      <p className="text-sm font-medium" data-testid="text-nudges-title">Duolingo-style nudges (in-app)</p>
                      <p className="mt-1 text-sm text-muted-foreground" data-testid="text-nudges-hint">
                        This prototype shows smart prompts inside the dashboard (not system push notifications on free-tier mockups).
                      </p>
                      <div className="mt-4 grid gap-3 md:grid-cols-2">
                        <div className="rounded-lg border bg-background/60 p-3" data-testid="card-nudge-rules">
                          <p className="text-sm font-medium" data-testid="text-rules-title">Rules</p>
                          <ul className="mt-2 space-y-1 text-sm text-muted-foreground" data-testid="list-nudge-rules">
                            <li>• 10 minutes before a block: “On deck”</li>
                            <li>• At start: “Start clean”</li>
                            <li>• 15 minutes before end: “Finish strong”</li>
                          </ul>
                        </div>
                        <div className="rounded-lg border bg-background/60 p-3" data-testid="card-nudge-tone">
                          <p className="text-sm font-medium" data-testid="text-tone-title">Tone</p>
                          <p className="mt-2 text-sm text-muted-foreground" data-testid="text-tone-body">
                            Calm mentor voice: firm, kind, dignity-centered.
                          </p>
                        </div>
                      </div>
                    </div>
                  </TabsContent>
                </Tabs>

                <DialogFooter className="mt-2">
                  <Button
                    variant="secondary"
                    onClick={() => {
                      setEditDraft(structuredClone(plan));
                      toast("Reverted changes");
                    }}
                    data-testid="button-settings-revert"
                  >
                    Revert
                  </Button>
                  <Button
                    onClick={() => {
                      setWeek((prev) => ({ ...prev, [selectedDayKey]: editDraft }));
                      setEditOpen(false);
                      toast("Saved", { description: "Your weekly plan was updated (in-memory mock)." });
                    }}
                    data-testid="button-settings-save"
                  >
                    Save
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          </div>
        </div>

        <AnimatePresence>
          {nudge && (
            <motion.div
              initial={{ opacity: 0, y: -12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -12 }}
              className="mb-6"
            >
              <div
                className={cn(
                  "flex items-start gap-3 rounded-2xl border bg-card p-4 card-glow",
                  nudge.kind === "success" && "ring-soft",
                )}
                data-testid="card-nudge"
              >
                <div className={cn("mt-0.5 grid h-9 w-9 place-items-center rounded-xl",
                  nudge.kind === "success" ? "bg-[hsl(170_72%_42%/.14)]" : "bg-[hsl(221_83%_53%/.12)]",
                )}>
                  {nudge.kind === "success" ? (
                    <CheckCircle2 className="h-4 w-4 text-[hsl(170_72%_40%)]" />
                  ) : (
                    <Sparkles className="h-4 w-4 text-[hsl(221_83%_53%)]" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium" data-testid="text-nudge-title">{nudge.title}</p>
                  <p className="mt-0.5 text-sm text-muted-foreground" data-testid="text-nudge-body">{nudge.body}</p>
                </div>
                <Button
                  variant="ghost"
                  className="-mr-2 mt-0.5"
                  onClick={clear}
                  data-testid="button-dismiss-nudge"
                >
                  Dismiss
                </Button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <div className="grid gap-4 md:grid-cols-12">
          <div className="md:col-span-12">
             <div className="mb-4 flex gap-2 overflow-x-auto pb-2 no-scrollbar" data-testid="grid-week-days">
                {(["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as DayKey[]).map((k) => {
                  const isSelected = k === selectedDayKey;
                  return (
                    <button
                      key={k}
                      onClick={() => {
                        const base = new Date();
                        const deltaMap: Record<DayKey, number> = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 0 };
                        const baseDay = base.getDay();
                        const targetDay = deltaMap[k];
                        const diff = targetDay - baseDay;
                        setSelectedDate(addMinutes(startOfDay(base), diff * 24 * 60));
                      }}
                      className={cn(
                        "flex min-w-[3.5rem] flex-col items-center justify-center rounded-xl border bg-card/50 py-2.5 transition",
                        isSelected && "ring-soft bg-card border-primary/20",
                      )}
                    >
                      <span className="text-[10px] uppercase text-muted-foreground">{k}</span>
                      <span className={cn("mt-0.5 text-sm font-bold", isSelected && "text-primary")}>
                        {format(addMinutes(startOfDay(new Date()), (["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(k) - (new Date().getDay() || 7) + 1) * 24 * 60), "d")}
                      </span>
                    </button>
                  );
                })}
              </div>
          </div>

          <div className="md:col-span-7 space-y-4">
            <Card className="rounded-2xl border bg-card card-glow overflow-hidden">
               <div className="border-b bg-gradient-to-b from-primary/5 to-transparent p-4">
                  <div className="flex items-center justify-between mb-2">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-primary/80">{plan.mode}</p>
                    <div className="pill">{weekRangeLabel}</div>
                  </div>
                  <h2 className="font-serif text-lg leading-snug">{plan.themeTitle}</h2>
                  <p className="mt-1 text-xs text-muted-foreground">{plan.themeBody}</p>
               </div>
               
               <div className="p-4 grid grid-cols-2 gap-4">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                       <p className="text-[10px] font-bold text-muted-foreground uppercase">Progress</p>
                       <p className="text-xs font-bold text-primary">{score}%</p>
                    </div>
                    <Progress value={score} className="h-1.5" />
                  </div>
                  <div className="space-y-1">
                    <p className="text-[10px] font-bold text-muted-foreground uppercase">Target</p>
                    <p className="text-xs font-bold">{done}/{total} blocks</p>
                  </div>
               </div>
            </Card>

            <div className="space-y-2.5" data-testid="list-activities">
                  {plan.activities
                    .slice()
                    .sort((a, b) => timeToMinutesHHmm(a.start) - timeToMinutesHHmm(b.start))
                    .map((a) => {
                      const Icon = typeIcon(a.type);
                      const s = timeToMinutesHHmm(a.start);
                      const e = timeToMinutesHHmm(a.end);
                      const active = isInWindow(nowMin, s, e) && isSameDay(selectedDate, new Date());
                      const upcoming = !active && s > nowMin && isSameDay(selectedDate, new Date());

                      return (
                        <motion.div
                          key={a.id}
                          layout
                          className={cn(
                            "relative overflow-hidden rounded-xl border bg-card/60 p-3 transition-all",
                            active && "ring-soft border-primary/30 bg-card",
                          )}
                          data-testid={`card-activity-${a.id}`}
                        >
                          <div className="flex items-center gap-3">
                            <div className={cn("grid h-9 w-9 place-items-center rounded-lg flex-shrink-0", PILLARS[a.pillar].color)}>
                              <Icon className="h-4 w-4" />
                            </div>

                            <div className="min-w-0 flex-1">
                              <p className="truncate text-sm font-bold">{a.title}</p>
                              <p className="text-[10px] font-medium text-muted-foreground">
                                {formatShortTime(a.start)} – {formatShortTime(a.end)}
                              </p>
                            </div>

                            <Button
                              variant={completion[a.id] ? "default" : "secondary"}
                              size="sm"
                              className="h-8 rounded-full px-4 text-[10px] font-bold"
                              onClick={() => {
                                const next = !completion[a.id];
                                setComplete(a.id, next);
                                toast(next ? "Marked complete" : "Marked incomplete");
                              }}
                            >
                              {completion[a.id] ? <CheckCircle2 className="h-3.5 w-3.5" /> : "DONE"}
                            </Button>
                          </div>
                        </motion.div>
                      );
                    })}
                </div>
              </div>
            </Card>
          </div>

          <div className="md:col-span-5 space-y-4">
              <Card className="rounded-2xl border bg-card p-4 card-glow" data-testid="card-goals">
                <div className="flex items-center justify-between mb-3">
                  <p className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">Goals</p>
                  <div className="pill">SMART</div>
                </div>

                <div className="grid gap-3">
                  {goals.map(goal => {
                    const Cat = GOAL_CATEGORIES[goal.category];
                    const progress = Math.round((goal.currentValue / goal.targetValue) * 100);
                    return (
                      <div key={goal.id} className="rounded-xl border bg-card/40 p-3">
                        <div className="flex items-center justify-between mb-2">
                          <div className="flex items-center gap-2">
                            <Cat.icon className={cn("h-3.5 w-3.5", goal.streak > 0 ? "text-primary" : "text-muted-foreground")} />
                            <p className="text-xs font-bold leading-tight">{goal.title}</p>
                          </div>
                          <div className="flex items-center gap-1 text-accent">
                            <Flame className="h-3 w-3" />
                            <span className="text-[10px] font-bold">{goal.streak}</span>
                          </div>
                        </div>
                        <Progress value={progress} className="h-1 rounded-full bg-secondary" />
                        <div className="mt-2 flex items-center justify-between">
                           <span className="text-[9px] text-muted-foreground">{goal.currentValue}/{goal.targetValue} {goal.unit}</span>
                           <Button 
                            variant="secondary" 
                            size="sm" 
                            className="h-6 text-[9px] rounded-full px-2 font-bold"
                            onClick={() => handleCheckIn(goal.id, goal.interval === "daily" ? 1 : Math.ceil(goal.targetValue * 0.05))}
                          >
                            LOG
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </Card>

              <Card className="rounded-2xl border bg-card p-4 card-glow">
                <p className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground mb-3">Reflection</p>
                <div className="space-y-3">
                  <Textarea
                    value={reflection.wins}
                    onChange={(e) =>
                      setReflectionByDate((prev) => ({ ...prev, [dateKey]: { ...reflection, wins: e.target.value } }))
                    }
                    className="min-h-[60px] text-xs bg-secondary/30 border-none rounded-xl"
                    placeholder="Today's wins?"
                  />
                  <Button
                    size="sm"
                    className="w-full rounded-xl text-xs font-bold h-9"
                    onClick={() => toast("Reflection saved")}
                  >
                    Save Entry
                  </Button>
                </div>
              </Card>

              {selectedDayKey === "Sun" && (
                <Card className="rounded-2xl border bg-card p-4 card-glow border-accent/20">
                  <p className="text-[10px] font-bold uppercase tracking-widest text-accent mb-3">Sunday Review</p>
                  <Button size="sm" variant="outline" className="w-full rounded-xl text-xs font-bold border-accent/30 text-accent h-9">
                    Start Guided Review
                  </Button>
                </Card>
              )}
          </div>
        </div>

        <div className="mt-8 text-center text-xs text-muted-foreground" data-testid="text-footer">
          Prototype mode: schedules, streaks, and reflections are stored in memory only.
        </div>
      </div>
    </div>
  );
}
