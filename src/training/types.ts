/** Body regions a user can record an injury or pain in. */
export const REGIONS = ['neck', 'shoulder', 'elbow', 'wrist_hand', 'upper_back', 'lower_back', 'hip', 'knee', 'ankle_foot'] as const;
export type Region = (typeof REGIONS)[number];

/** How much an exercise loads a region: 0 negligible, 1 low, 2 moderate, 3 high. */
export type LoadLevel = 0 | 1 | 2 | 3;

export type Phase = 'acute' | 'recovering' | 'managed';

export interface InjuryEntry {
  readonly id: string;
  readonly region: Region;
  /** acute = new or flared up; recovering = improving; managed = long-standing and stable. */
  readonly phase: Phase;
  /** Current pain at rest or with daily activity, 0 (none) to 10 (worst). */
  readonly pain: number;
  /** Free-text note. Stored on the device only. */
  readonly note?: string;
  /** User reports a clinician has given advice for this problem. */
  readonly seenClinician?: boolean;
  /** Movements the user has been told, or has found, to avoid. */
  readonly avoidExerciseIds?: readonly string[];
}

export interface InjuryProfile {
  readonly entries: readonly InjuryEntry[];
  readonly redFlags: readonly RedFlag[];
}

export const RED_FLAGS = [
  'bladder_or_bowel_control_loss',
  'numbness_groin_or_saddle_area',
  'new_leg_weakness',
  'fever_or_feeling_unwell_with_pain',
  'unexplained_weight_loss',
  'pain_after_fall_or_accident',
  'history_of_cancer_or_osteoporosis_with_new_pain',
  'visible_deformity_or_swelling',
  'chest_pain_or_breathlessness_with_exercise',
] as const;
export type RedFlag = (typeof RED_FLAGS)[number];

export type MovementPattern =
  | 'squat' | 'lunge' | 'hinge' | 'bridge' | 'push' | 'pull' | 'overhead' | 'core'
  | 'rotation_cuff' | 'mobility' | 'cardio' | 'plyometric' | 'isometric';

export interface Exercise {
  readonly id: string;
  readonly name: string;
  readonly pattern: MovementPattern;
  readonly equipment: 'none' | 'dumbbells' | 'band' | 'machine' | 'bike';
  /** Load on each region. Regions not listed are treated as 0. */
  readonly load: Readonly<Partial<Record<Region, LoadLevel>>>;
  readonly impact?: boolean;
  /** Easier or gentler options, best first. */
  readonly easier: readonly string[];
  /** Typical healthy-user prescription. */
  readonly base: { readonly sets: number; readonly reps: number; readonly restSec: number };
}

export type VerdictKind = 'ok' | 'modify' | 'avoid' | 'medical_first';

export interface Verdict {
  readonly kind: VerdictKind;
  readonly reasons: readonly string[];
  /** Exercise ids to do instead (only for modify/avoid). */
  readonly alternatives: readonly string[];
}

export interface Dose {
  readonly sets: number;
  readonly reps: number;
  readonly restSec: number;
  readonly perWeek: number;
  /** Highest pain, 0-10, that is acceptable during the exercise. */
  readonly maxPainDuring: number;
  readonly notes: readonly string[];
}

export type PainCheckResult = 'progress' | 'hold' | 'regress' | 'stop_and_seek_advice';
