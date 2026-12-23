import { EXERCISES, EXERCISE_BY_ID } from './exercises';
import type { Dose, Exercise, InjuryEntry, InjuryProfile, LoadLevel, PainCheckResult, Region, RedFlag, Verdict } from './types';

/*
 * Conservative, rule-based exercise screening. It never diagnoses and never replaces a clinician.
 * Rules marked DESIGN are this project's cautious assumptions and need clinician review before release.
 * Rules marked SOURCE are taken from published guidance listed in docs/INJURY_GUIDANCE.md.
 */

const URGENT_FLAGS: ReadonlySet<RedFlag> = new Set<RedFlag>([
  'bladder_or_bowel_control_loss',
  'numbness_groin_or_saddle_area',
  'new_leg_weakness',
  'chest_pain_or_breathlessness_with_exercise',
]);

export interface RedFlagScreen {
  readonly canTrain: boolean;
  readonly urgency: 'none' | 'soon' | 'urgent';
  readonly message: string;
}

/** SOURCE: NHS and clinical pages list these as reasons to get medical advice before exercising. */
export function screenRedFlags(flags: readonly RedFlag[]): RedFlagScreen {
  if (flags.length === 0) return { canTrain: true, urgency: 'none', message: '' };
  if (flags.some((f) => URGENT_FLAGS.has(f))) {
    return { canTrain: false, urgency: 'urgent', message: 'These symptoms can be serious. Get urgent medical advice (for example call your local emergency number or NHS 111 in the UK) before training.' };
  }
  return { canTrain: false, urgency: 'soon', message: 'Please see a doctor or physiotherapist before training. You can come back and update your profile afterwards.' };
}

/** Highest load level the user should do for one entry. -1 means none. DESIGN. */
export function allowedLevel(entry: InjuryEntry): LoadLevel {
  const pain = Math.max(0, Math.min(10, Math.round(entry.pain)));
  if (entry.phase === 'acute' || pain >= 7) return 0;
  if (pain >= 4) return 1;
  if (entry.phase === 'recovering') return 2;
  return 3;
}

function allowedByRegion(entries: readonly InjuryEntry[]): Map<Region, LoadLevel> {
  const m = new Map<Region, LoadLevel>();
  for (const en of entries) {
    const a = allowedLevel(en);
    const cur = m.get(en.region);
    m.set(en.region, cur === undefined ? a : (Math.min(cur, a) as LoadLevel));
  }
  return m;
}

const IMPACT_REGIONS: readonly Region[] = ['knee', 'hip', 'ankle_foot', 'lower_back'];

const REGION_LABEL: Record<Region, string> = {
  neck: 'neck', shoulder: 'shoulder', elbow: 'elbow', wrist_hand: 'wrist or hand', upper_back: 'upper back',
  lower_back: 'lower back', hip: 'hip', knee: 'knee', ankle_foot: 'ankle or foot',
};
const LEVEL_WORD: Record<number, string> = { 0: 'only gentle movement', 1: 'low loads', 2: 'moderate loads', 3: 'normal loads' };

export function assess(profile: InjuryProfile, ex: Exercise): Verdict {
  if (profile.redFlags.length > 0) {
    return { kind: 'medical_first', reasons: ['You reported a symptom that needs medical advice before training.'], alternatives: [] };
  }
  const reasons: string[] = [];
  let worst = 0; // 0 ok, 1 modify, 2 avoid
  for (const en of profile.entries) {
    if (en.avoidExerciseIds?.includes(ex.id)) { worst = 2; reasons.push('You marked this exercise to avoid.'); }
  }
  const allowed = allowedByRegion(profile.entries);
  for (const [region, level] of allowed) {
    const load = (ex.load[region] ?? 0) as number;
    let diff = load - level;
    if (ex.impact && IMPACT_REGIONS.includes(region) && level < 3) diff = Math.max(diff, 2);
    if (diff >= 1) {
      worst = Math.max(worst, diff >= 2 ? 2 : 1);
      reasons.push(`Your ${REGION_LABEL[region]} currently allows ${LEVEL_WORD[level]}; this exercise ${ex.impact ? 'is high impact' : 'loads it more than that'}.`);
    }
  }
  if (worst === 0) return { kind: 'ok', reasons: [], alternatives: [] };
  return { kind: worst === 2 ? 'avoid' : 'modify', reasons, alternatives: alternativesFor(profile, ex) };
}

function alternativesFor(profile: InjuryProfile, ex: Exercise): readonly string[] {
  const out: string[] = [];
  const seen = new Set<string>([ex.id]);
  const walk = (cur: Exercise, depth: number): void => {
    if (depth > 3) return;
    for (const id of cur.easier) {
      const nx = EXERCISE_BY_ID.get(id);
      if (!nx || seen.has(id)) continue;
      seen.add(id);
      if (assess(profile, nx).kind === 'ok') out.push(id);
      else walk(nx, depth + 1);
    }
  };
  walk(ex, 0);
  return out.slice(0, 3);
}

export interface LibraryView {
  readonly ok: readonly Exercise[];
  readonly modify: readonly Exercise[];
  readonly avoid: readonly Exercise[];
  readonly medicalFirst: boolean;
}

export function filterLibrary(profile: InjuryProfile, library: readonly Exercise[] = EXERCISES): LibraryView {
  if (profile.redFlags.length > 0) return { ok: [], modify: [], avoid: [], medicalFirst: true };
  const ok: Exercise[] = []; const modify: Exercise[] = []; const avoid: Exercise[] = [];
  for (const ex of library) {
    const k = assess(profile, ex).kind;
    (k === 'ok' ? ok : k === 'modify' ? modify : avoid).push(ex);
  }
  return { ok, modify, avoid, medicalFirst: false };
}

const clamp = (n: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, n));

/** Cautious dose. SOURCE ranges are noted in docs/INJURY_GUIDANCE.md; everything else is DESIGN. */
export function prescribe(profile: InjuryProfile, ex: Exercise): Dose {
  const allowed = allowedByRegion(profile.entries);
  const touched: Region[] = [];
  let level: LoadLevel = 3;
  for (const [region, lv] of allowed) {
    if (((ex.load[region] ?? 0) as number) > 0 || ex.load[region] === 0) {
      if (region in ex.load) { touched.push(region); level = Math.min(level, lv) as LoadLevel; }
    }
  }
  const notes: string[] = ['Mild discomfort is fine. Stop if the pain gets worse, or if you notice new numbness, tingling or weakness.'];
  const hold = ex.base.reps === 1 && (ex.pattern === 'isometric' || ex.pattern === 'core');
  let { sets, reps, restSec } = ex.base;
  let perWeek = 3;
  if (touched.length > 0 && level < 3) {
    if (level === 2) { sets = Math.min(sets, 3); reps = clamp(reps, 8, 15); restSec = Math.max(restSec, 60); }
    else if (level === 1) { sets = 2; reps = clamp(reps, 10, 15); restSec = Math.max(restSec, 60); }
    else { sets = hold ? 2 : 1; reps = clamp(reps, 5, 10); restSec = Math.max(restSec, 45); perWeek = 5; notes.push('Slow, easy and well within comfort. Gentle movement is usually safe and helpful.'); }
  }
  if (touched.includes('knee') && (allowed.get('knee') ?? 3) >= 2 && !hold && ex.pattern !== 'cardio') {
    reps = Math.max(reps, (allowed.get('knee') ?? 3) === 3 ? 20 : 15);
    notes.push('Knee guidance favours higher repetitions with a lighter load, built up gradually, a few times a week.');
  }
  if (touched.includes('shoulder') && (allowed.get('shoulder') ?? 3) >= 1 && !hold) {
    reps = clamp(reps, 10, 15);
    notes.push('Shoulder rehab studies use 1 to 3 sets and 4 to 30 reps. Start at the easy end.');
  }
  if (hold) notes.push('Hold for 10 to 30 seconds per set, breathing normally.');
  if (ex.pattern === 'cardio') notes.push('Keep it easy and conversational. Build time gradually.');
  return { sets, reps, restSec, perWeek, maxPainDuring: 3, notes };
}

export interface PainCheckInput {
  /** Highest pain during the session, 0 to 10. */
  readonly during: number;
  /** Pain settled back to usual within 24 hours. */
  readonly settledWithin24h: boolean;
  /** New numbness, tingling, weakness or sharp shooting pain. */
  readonly newNeurologicalSymptoms: boolean;
  /** Sessions in a row that were comfortable and settled. */
  readonly goodSessionsInRow: number;
}

/** DESIGN rules for progressing, holding or backing off. */
export function painCheck(i: PainCheckInput): PainCheckResult {
  if (i.newNeurologicalSymptoms || i.during >= 7) return 'stop_and_seek_advice';
  if (i.during >= 6 || (!i.settledWithin24h && i.during >= 4)) return 'regress';
  if (i.during >= 4 || !i.settledWithin24h) return 'hold';
  return i.goodSessionsInRow >= 2 ? 'progress' : 'hold';
}
