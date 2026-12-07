export interface Me {
  account_id: string;
  user_id: string;
  email: string;
  role: "USER" | "ADMIN";
  display_name: string | null;
  timezone: string;
  notify_channels: string[];
  ai_consent: boolean;
  has_profile: boolean;
  has_active_goal: boolean;
  has_active_plan: boolean;
  created_at: string;
  telegram_linked: boolean;
}

export interface Goal {
  id: string;
  start_length_cm: number;
  target_length_cm: number;
  target_date: string | null;
  status: string;
}

export interface Profile {
  hair_type: string;
  porosity: string;
  thickness: string | null;
  scalp: string | null;
  chemical_history: string[];
  heat_styling_per_week: number;
  base_length_cm: number;
  goal: Goal | null;
}

export interface PlanItem {
  id: string;
  procedure_type_id: string;
  procedure_code: string;
  procedure_name: string;
  category: string;
  is_heat: boolean;
  recurrence: string;
  recurrence_label: string;
  preferred_time: string | null;
  product: string | null;
  reminder_enabled: boolean;
  source_rule: string | null;
}

export interface Plan {
  id: string;
  status: "DRAFT" | "ACTIVE" | "ARCHIVED";
  created_at: string;
  activated_at: string | null;
  items: PlanItem[];
}

export interface Procedure {
  id: string;
  code: string;
  name: string;
  category: string;
  description: string;
  default_recurrence: string;
  default_time: string | null;
  min_interval_days: number;
  is_heat: boolean;
}

export interface Today {
  day: string;
  items: { item: PlanItem; done: boolean; heat_protection_used: boolean | null }[];
  done_count: number;
  planned_count: number;
  note: string | null;
  rating: number | null;
  regularity_14d: number | null;
  streak_days: number;
}

export interface DiaryDay {
  day: string;
  planned_count: number;
  done_count: number;
  entries: {
    id: string;
    type: "PROCEDURE" | "NOTE" | "HAIRCUT";
    procedure_name: string | null;
    done: boolean;
    heat_protection_used: boolean | null;
    note: string | null;
    rating: number | null;
    cut_length_cm: number | null;
    created_at: string;
  }[];
}

export interface Photo {
  id: string;
  angle: "BACK" | "SIDE" | "ENDS";
  width: number;
  height: number;
  sharpness: number;
  brightness: number;
  meta?: { faces?: number; wb?: [number, number, number] | null } | null;
}

export interface CheckIn {
  id: string;
  status: "DRAFT" | "ANALYZING" | "AWAITING_MANUAL" | "DONE";
  created_at: string;
  completed_at: string | null;
  ai_attempts: number;
  ai_result: { density: number; split_ends: number; shine: number; smoothness: number; frizz?: number; oiliness?: number; comment?: string } | null;
  photos: Photo[];
  measurement: {
    measured_on: string;
    length_cm: number;
    density_score: number | null;
    split_ends_score: number | null;
    shine_score: number | null;
    smoothness_score: number | null;
    frizz_score?: number | null;
    oiliness_score?: number | null;
    source: string;
  } | null;
}

export interface Forecast {
  status: "READY" | "DEFERRED";
  message?: string | null;
  missing?: { check_ins: number; days: number } | null;
  velocity_cm_month?: number | null;
  sigma_cm_month?: number | null;
  last_length_cm?: number | null;
  last_date?: string | null;
  target_length_cm?: number | null;
  goal_date?: string | null;
  goal_date_lo?: string | null;
  goal_date_hi?: string | null;
  deviation_cm?: number | null;
  deviation_flag: boolean;
  regularity?: number | null;
  is_stale: boolean;
  factors?: Record<string, number | null> | null;
  points: { day: string; length_cm: number; lo_cm: number; hi_cm: number }[];
  actual: { day: string; length_cm: number; density_score: number | null; split_ends_score: number | null }[];
}

export interface Recommendation {
  id: string;
  rule_code: string;
  title: string;
  explanation: string;
  action: { procedure_code: string; recurrence: string } | null;
  action_label: string | null;
  medical: boolean;
  status: string;
  created_at: string;
}

export interface Notice {
  id: string;
  code: string;
  title: string;
  body: string;
  link: string | null;
  created_at: string;
  read: boolean;
}

export interface HealthIndex {
  score: number | null;
  label: string | null;
  parts: Partial<Record<"condition" | "care" | "protection", number>>;
  weights?: Partial<Record<"condition" | "care" | "protection", number>>;
  scores?: Record<string, number>;
}
