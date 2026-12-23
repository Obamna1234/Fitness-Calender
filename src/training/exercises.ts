import type { Exercise } from './types';

const e = (x: Exercise): Exercise => x;

/** Starter library. Load levels are design estimates and need clinician review before release. */
export const EXERCISES: readonly Exercise[] = [
  e({ id: 'bodyweight_squat', name: 'Bodyweight squat', pattern: 'squat', equipment: 'none', load: { knee: 2, hip: 2, lower_back: 1, ankle_foot: 1 }, easier: ['sit_to_stand', 'wall_sit'], base: { sets: 3, reps: 12, restSec: 60 } }),
  e({ id: 'sit_to_stand', name: 'Sit to stand (from a chair)', pattern: 'squat', equipment: 'none', load: { knee: 1, hip: 1, lower_back: 0 }, easier: [], base: { sets: 3, reps: 10, restSec: 45 } }),
  e({ id: 'wall_sit', name: 'Wall sit (hold)', pattern: 'isometric', equipment: 'none', load: { knee: 2, hip: 1 }, easier: ['sit_to_stand'], base: { sets: 3, reps: 1, restSec: 60 } }),
  e({ id: 'goblet_squat', name: 'Goblet squat', pattern: 'squat', equipment: 'dumbbells', load: { knee: 3, hip: 2, lower_back: 2, ankle_foot: 1 }, easier: ['bodyweight_squat', 'sit_to_stand'], base: { sets: 3, reps: 10, restSec: 90 } }),
  e({ id: 'reverse_lunge', name: 'Reverse lunge', pattern: 'lunge', equipment: 'none', load: { knee: 2, hip: 2, lower_back: 1, ankle_foot: 1 }, easier: ['step_up_low', 'bodyweight_squat'], base: { sets: 3, reps: 8, restSec: 60 } }),
  e({ id: 'step_up_low', name: 'Low step-up', pattern: 'lunge', equipment: 'none', load: { knee: 1, hip: 1, ankle_foot: 1 }, easier: ['sit_to_stand'], base: { sets: 3, reps: 10, restSec: 60 } }),
  e({ id: 'jump_squat', name: 'Jump squat', pattern: 'plyometric', equipment: 'none', impact: true, load: { knee: 3, hip: 3, lower_back: 2, ankle_foot: 3 }, easier: ['bodyweight_squat'], base: { sets: 3, reps: 8, restSec: 90 } }),
  e({ id: 'dumbbell_rdl', name: 'Dumbbell Romanian deadlift', pattern: 'hinge', equipment: 'dumbbells', load: { lower_back: 3, hip: 2, knee: 1 }, easier: ['hip_hinge_bodyweight', 'glute_bridge'], base: { sets: 3, reps: 10, restSec: 90 } }),
  e({ id: 'hip_hinge_bodyweight', name: 'Bodyweight hip hinge', pattern: 'hinge', equipment: 'none', load: { lower_back: 1, hip: 1 }, easier: ['glute_bridge', 'pelvic_tilt'], base: { sets: 3, reps: 10, restSec: 45 } }),
  e({ id: 'glute_bridge', name: 'Glute bridge', pattern: 'bridge', equipment: 'none', load: { hip: 1, lower_back: 1, knee: 1 }, easier: ['pelvic_tilt'], base: { sets: 3, reps: 12, restSec: 45 } }),
  e({ id: 'single_leg_bridge', name: 'Single-leg glute bridge', pattern: 'bridge', equipment: 'none', load: { hip: 2, lower_back: 1, knee: 1 }, easier: ['glute_bridge'], base: { sets: 3, reps: 8, restSec: 60 } }),
  e({ id: 'push_up', name: 'Push-up', pattern: 'push', equipment: 'none', load: { shoulder: 2, wrist_hand: 2, elbow: 2, lower_back: 1, neck: 1 }, easier: ['incline_push_up', 'knee_push_up'], base: { sets: 3, reps: 10, restSec: 60 } }),
  e({ id: 'incline_push_up', name: 'Incline push-up (hands on a bench)', pattern: 'push', equipment: 'none', load: { shoulder: 1, wrist_hand: 1, elbow: 1 }, easier: ['wall_push_up'], base: { sets: 3, reps: 10, restSec: 60 } }),
  e({ id: 'knee_push_up', name: 'Knee push-up', pattern: 'push', equipment: 'none', load: { shoulder: 1, wrist_hand: 2, elbow: 1 }, easier: ['wall_push_up'], base: { sets: 3, reps: 10, restSec: 60 } }),
  e({ id: 'wall_push_up', name: 'Wall push-up', pattern: 'push', equipment: 'none', load: { shoulder: 1, wrist_hand: 1, elbow: 0 }, easier: [], base: { sets: 3, reps: 12, restSec: 45 } }),
  e({ id: 'db_overhead_press', name: 'Dumbbell overhead press', pattern: 'overhead', equipment: 'dumbbells', load: { shoulder: 3, neck: 1, upper_back: 1, lower_back: 2, elbow: 1, wrist_hand: 1 }, easier: ['landmine_or_incline_press', 'band_external_rotation'], base: { sets: 3, reps: 8, restSec: 90 } }),
  e({ id: 'landmine_or_incline_press', name: 'Incline dumbbell press (low incline)', pattern: 'push', equipment: 'dumbbells', load: { shoulder: 2, elbow: 1, wrist_hand: 1 }, easier: ['incline_push_up'], base: { sets: 3, reps: 10, restSec: 75 } }),
  e({ id: 'lateral_raise', name: 'Dumbbell lateral raise (light)', pattern: 'overhead', equipment: 'dumbbells', load: { shoulder: 2, neck: 1 }, easier: ['band_external_rotation'], base: { sets: 3, reps: 12, restSec: 60 } }),
  e({ id: 'band_external_rotation', name: 'Band external rotation (elbow at side)', pattern: 'rotation_cuff', equipment: 'band', load: { shoulder: 1, elbow: 0 }, easier: [], base: { sets: 3, reps: 12, restSec: 45 } }),
  e({ id: 'band_row', name: 'Band row', pattern: 'pull', equipment: 'band', load: { shoulder: 1, upper_back: 1, elbow: 1, lower_back: 0 }, easier: ['band_external_rotation'], base: { sets: 3, reps: 12, restSec: 60 } }),
  e({ id: 'one_arm_db_row', name: 'One-arm dumbbell row', pattern: 'pull', equipment: 'dumbbells', load: { shoulder: 2, upper_back: 1, lower_back: 2, elbow: 1, wrist_hand: 1 }, easier: ['band_row'], base: { sets: 3, reps: 10, restSec: 75 } }),
  e({ id: 'plank', name: 'Front plank (hold)', pattern: 'core', equipment: 'none', load: { lower_back: 2, shoulder: 2, wrist_hand: 2, neck: 1 }, easier: ['plank_on_knees', 'dead_bug'], base: { sets: 3, reps: 1, restSec: 45 } }),
  e({ id: 'plank_on_knees', name: 'Front plank on knees (hold)', pattern: 'core', equipment: 'none', load: { lower_back: 1, shoulder: 1, wrist_hand: 1 }, easier: ['dead_bug'], base: { sets: 3, reps: 1, restSec: 45 } }),
  e({ id: 'dead_bug', name: 'Dead bug', pattern: 'core', equipment: 'none', load: { lower_back: 1, hip: 1 }, easier: ['pelvic_tilt'], base: { sets: 3, reps: 8, restSec: 45 } }),
  e({ id: 'bird_dog', name: 'Bird dog', pattern: 'core', equipment: 'none', load: { lower_back: 1, shoulder: 1, wrist_hand: 1, knee: 1, hip: 1 }, easier: ['dead_bug'], base: { sets: 3, reps: 8, restSec: 45 } }),
  e({ id: 'pelvic_tilt', name: 'Pelvic tilt (lying)', pattern: 'mobility', equipment: 'none', load: { lower_back: 0, hip: 0 }, easier: [], base: { sets: 2, reps: 10, restSec: 30 } }),
  e({ id: 'knee_to_chest', name: 'Knee to chest stretch', pattern: 'mobility', equipment: 'none', load: { lower_back: 0, hip: 0, knee: 0 }, easier: [], base: { sets: 2, reps: 8, restSec: 30 } }),
  e({ id: 'cat_camel', name: 'Cat-camel', pattern: 'mobility', equipment: 'none', load: { lower_back: 0, upper_back: 0, wrist_hand: 1, shoulder: 1 }, easier: ['pelvic_tilt'], base: { sets: 2, reps: 10, restSec: 30 } }),
  e({ id: 'walking', name: 'Walking', pattern: 'cardio', equipment: 'none', load: { knee: 1, hip: 1, ankle_foot: 1, lower_back: 0 }, easier: [], base: { sets: 1, reps: 1, restSec: 0 } }),
  e({ id: 'stationary_bike', name: 'Stationary bike (easy)', pattern: 'cardio', equipment: 'bike', load: { knee: 1, hip: 1, ankle_foot: 0, lower_back: 0 }, easier: ['walking'], base: { sets: 1, reps: 1, restSec: 0 } }),
  e({ id: 'running', name: 'Running', pattern: 'cardio', equipment: 'none', impact: true, load: { knee: 3, hip: 2, ankle_foot: 3, lower_back: 2 }, easier: ['walking', 'stationary_bike'], base: { sets: 1, reps: 1, restSec: 0 } }),
] as const;

export const EXERCISE_BY_ID: ReadonlyMap<string, Exercise> = new Map(EXERCISES.map((x) => [x.id, x]));
