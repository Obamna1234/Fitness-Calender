import { describe, expect, it } from 'vitest';
import { EXERCISES, EXERCISE_BY_ID, REGIONS, RED_FLAGS, allowedLevel, assess, filterLibrary, painCheck, prescribe, screenRedFlags } from '../src/training';
import type { InjuryEntry, InjuryProfile, Phase, Region } from '../src/training';

const entry = (region: Region, phase: Phase, pain: number, extra: Partial<InjuryEntry> = {}): InjuryEntry => ({ id: `${region}-${phase}-${pain}`, region, phase, pain, ...extra });
const prof = (entries: InjuryEntry[], redFlags: InjuryProfile['redFlags'] = []): InjuryProfile => ({ entries, redFlags });
const ex = (id: string) => { const x = EXERCISE_BY_ID.get(id); if (!x) throw new Error(id); return x; };

describe('library integrity', () => {
  it('ids are unique and every "easier" reference exists and is not itself', () => {
    expect(new Set(EXERCISES.map((e) => e.id)).size).toBe(EXERCISES.length);
    for (const e of EXERCISES) for (const id of e.easier) { expect(EXERCISE_BY_ID.has(id)).toBe(true); expect(id).not.toBe(e.id); }
  });
  it('easier options never load a region more than the original', () => {
    for (const e of EXERCISES) for (const id of e.easier) for (const r of REGIONS) {
      expect(ex(id).load[r] ?? 0).toBeLessThanOrEqual(Math.max(e.load[r] ?? 0, 1));
    }
  });
});

describe('red flags', () => {
  it('no flags allows training', () => expect(screenRedFlags([]).canTrain).toBe(true));
  it('serious flags are urgent', () => {
    for (const f of ['bladder_or_bowel_control_loss', 'numbness_groin_or_saddle_area', 'new_leg_weakness'] as const) {
      const r = screenRedFlags([f]); expect(r.canTrain).toBe(false); expect(r.urgency).toBe('urgent');
    }
  });
  it('every flag blocks training and every exercise says medical_first', () => {
    for (const f of RED_FLAGS) {
      expect(screenRedFlags([f]).canTrain).toBe(false);
      const p = prof([], [f]);
      for (const e of EXERCISES) expect(assess(p, e).kind).toBe('medical_first');
      expect(filterLibrary(p).medicalFirst).toBe(true);
    }
  });
});

describe('allowed level', () => {
  it('maps phase and pain conservatively', () => {
    expect(allowedLevel(entry('knee', 'acute', 1))).toBe(0);
    expect(allowedLevel(entry('knee', 'managed', 8))).toBe(0);
    expect(allowedLevel(entry('knee', 'managed', 5))).toBe(1);
    expect(allowedLevel(entry('knee', 'recovering', 2))).toBe(2);
    expect(allowedLevel(entry('knee', 'managed', 2))).toBe(3);
  });
});

describe('verdicts', () => {
  it('no injuries: everything ok', () => {
    for (const e of EXERCISES) expect(assess(prof([]), e).kind).toBe('ok');
  });
  it('acute low back: RDL avoided, gentle mobility ok, alternatives offered are ok', () => {
    const p = prof([entry('lower_back', 'acute', 6)]);
    expect(assess(p, ex('dumbbell_rdl')).kind).toBe('avoid');
    expect(assess(p, ex('pelvic_tilt')).kind).toBe('ok');
    expect(assess(p, ex('walking')).kind).toBe('ok');
    const v = assess(p, ex('dumbbell_rdl'));
    expect(v.alternatives.length).toBeGreaterThan(0);
    for (const id of v.alternatives) expect(assess(p, ex(id)).kind).toBe('ok');
    expect(v.reasons.join(' ')).toContain('lower back');
  });
  it('recovering knee: jump squat and running avoided, bodyweight squat ok, goblet squat modify', () => {
    const p = prof([entry('knee', 'recovering', 2)]);
    expect(assess(p, ex('jump_squat')).kind).toBe('avoid');
    expect(assess(p, ex('running')).kind).toBe('avoid');
    expect(assess(p, ex('bodyweight_squat')).kind).toBe('ok');
    expect(assess(p, ex('goblet_squat')).kind).toBe('modify');
  });
  it('painful shoulder: overhead press avoided, wall push-up and band rotation ok', () => {
    const p = prof([entry('shoulder', 'recovering', 5)]);
    expect(assess(p, ex('db_overhead_press')).kind).toBe('avoid');
    expect(assess(p, ex('push_up')).kind).toBe('modify');
    expect(assess(p, ex('wall_push_up')).kind).toBe('ok');
    expect(assess(p, ex('band_external_rotation')).kind).toBe('ok');
  });
  it('user-marked avoid always wins', () => {
    const p = prof([entry('knee', 'managed', 0, { avoidExerciseIds: ['bodyweight_squat'] })]);
    expect(assess(p, ex('bodyweight_squat')).kind).toBe('avoid');
  });
  it('multiple injuries: the strictest region decides', () => {
    const p = prof([entry('knee', 'managed', 1), entry('shoulder', 'acute', 3)]);
    expect(assess(p, ex('push_up')).kind).toBe('avoid');
    expect(assess(p, ex('goblet_squat')).kind).toBe('ok');
  });
  it('invariant: an "ok" verdict never exceeds the allowed level in any injured region (exhaustive)', () => {
    const phases: Phase[] = ['acute', 'recovering', 'managed'];
    for (const region of REGIONS) for (const phase of phases) for (const pain of [0, 2, 3, 4, 6, 7, 10]) {
      const en = entry(region, phase, pain); const p = prof([en]); const lim = allowedLevel(en);
      for (const e of EXERCISES) {
        const v = assess(p, e);
        if (v.kind === 'ok') {
          expect(e.load[region] ?? 0).toBeLessThanOrEqual(lim);
          if (e.impact && lim < 3 && ['knee', 'hip', 'ankle_foot', 'lower_back'].includes(region)) throw new Error('impact allowed');
        }
        for (const id of v.alternatives) expect(assess(p, ex(id)).kind).toBe('ok');
      }
    }
  });
  it('is deterministic and does not mutate input', () => {
    const p = prof([entry('knee', 'recovering', 3)]); const snap = JSON.stringify(p);
    const a = JSON.stringify(filterLibrary(p)); const b = JSON.stringify(filterLibrary(p));
    expect(a).toBe(b); expect(JSON.stringify(p)).toBe(snap);
  });
});

describe('dose', () => {
  it('healthy user gets the base dose', () => {
    const d = prescribe(prof([]), ex('bodyweight_squat'));
    expect(d.sets).toBe(3); expect(d.reps).toBe(12);
  });
  it('acute pain lowers volume and raises frequency of gentle work', () => {
    const d = prescribe(prof([entry('lower_back', 'acute', 3)]), ex('pelvic_tilt'));
    expect(d.sets).toBeLessThanOrEqual(2); expect(d.reps).toBeLessThanOrEqual(10); expect(d.maxPainDuring).toBe(3);
  });
  it('knee guidance uses higher reps at lower load', () => {
    const d = prescribe(prof([entry('knee', 'managed', 1)]), ex('bodyweight_squat'));
    expect(d.reps).toBeGreaterThanOrEqual(15);
  });
  it('never exceeds the base volume when injured (sets) and always carries the stop note', () => {
    for (const e of EXERCISES) {
      const d = prescribe(prof([entry('knee', 'recovering', 3), entry('shoulder', 'recovering', 3)]), e);
      expect(d.sets).toBeLessThanOrEqual(e.base.sets);
      expect(d.notes.join(' ')).toMatch(/Stop if the pain gets worse/);
    }
  });
});

describe('pain check', () => {
  const base = { during: 2, settledWithin24h: true, newNeurologicalSymptoms: false, goodSessionsInRow: 2 };
  it('progresses only after repeated comfortable sessions', () => {
    expect(painCheck(base)).toBe('progress');
    expect(painCheck({ ...base, goodSessionsInRow: 1 })).toBe('hold');
  });
  it('backs off on worse pain', () => {
    expect(painCheck({ ...base, during: 5 })).toBe('hold');
    expect(painCheck({ ...base, during: 6 })).toBe('regress');
    expect(painCheck({ ...base, settledWithin24h: false, during: 4 })).toBe('regress');
  });
  it('stops on severe pain or neurological symptoms', () => {
    expect(painCheck({ ...base, during: 7 })).toBe('stop_and_seek_advice');
    expect(painCheck({ ...base, newNeurologicalSymptoms: true })).toBe('stop_and_seek_advice');
  });
});
