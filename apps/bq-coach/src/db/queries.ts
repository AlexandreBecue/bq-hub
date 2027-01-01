import { db, generateId, type RecordEntry, type CollectionSchema } from './index';
import { computed, ref } from 'vue';
import { 
  DEFAULT_EXERCISES, 
  DEFAULT_WORKOUTS, 
  DEFAULT_TEMPLATES 
} from './defaultData';
import type { 
  DayWorkout, 
  Exercise, 
  CardioWorkout, 
  CircuitExercise, 
  FinisherExercise 
} from '../types';

export const COACH_PROGRAMME_COL_ID = 'col-p4k1m8v2s';
export const COACH_TEMPLATES_COL_ID = 'col-t7y3q9z1f';
export const COACH_SPORTS_COL_ID = 'col-s8d2m4k7v';
export const SPORT_SEANCES_COL_ID = 'col-ejieq9cvm';
export const SPORT_EXERCICES_COL_ID = 'col-g87w9bmlw';
export const SPORT_CARDIO_COL_ID = 'col-c686fcnxs';
export const COACH_EXERCISES_COL_ID = 'col-iust0i8qd';
export const COACH_EQUIPMENT_COL_ID = 'col-4rvrdd8yr';
const COACH_PROGRAM_RECORD_IDS: Record<number, string> = {
  0: 'rec-hq0vzfms5',
  1: 'rec-eb7g32eok',
  2: 'rec-goxoounq2',
  3: 'rec-1fbhmu9kd',
  4: 'rec-97r76msbf',
  5: 'rec-z0k9c8ljq',
  6: 'rec-j3wa61dk1'
};

export const DAYS_NAMES = ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'];

export const exercisesCatalogue = ref<Exercise[]>([...DEFAULT_EXERCISES]);
export const exercisesMap = computed<Record<string, Exercise>>(() => Object.fromEntries(
  exercisesCatalogue.value.map(e => [e.id, e])
));

export async function loadExerciseCatalogue(): Promise<Exercise[]> {
  const records = await db.records.where('collectionId').equals(COACH_EXERCISES_COL_ID).toArray();
  exercisesCatalogue.value = records.filter(record => !record.deletedAt).map(record => ({
    id: record.id!,
    name: String(record.data.name || ''),
    shortName: String(record.data.shortName || record.data.name || ''),
    type: String(record.data.type || 'dynamic'),
    category: String(record.data.category || 'other'),
    primaryMuscle: String(record.data.primaryMuscle || ''),
    secondaryMuscles: Array.isArray(record.data.secondaryMuscles) ? record.data.secondaryMuscles : [],
    equipment: Array.isArray(record.data.equipment) ? record.data.equipment : [],
    notes: String(record.data.notes || '')
  }));
  exercisesCatalogue.value.sort((a, b) => a.name.localeCompare(b.name, 'fr'));
  return exercisesCatalogue.value;
}

export async function getCoachEquipment(): Promise<RecordEntry[]> {
  const records = await db.records.where('collectionId').equals(COACH_EQUIPMENT_COL_ID).toArray();
  return records.filter(record => !record.deletedAt).sort((a, b) => String(a.data.nom).localeCompare(String(b.data.nom), 'fr'));
}

export async function addCoachEquipment(name: string): Promise<void> {
  const trimmed = name.trim();
  if (!trimmed) return;
  const existing = await getCoachEquipment();
  if (existing.some(item => String(item.data.nom).toLocaleLowerCase() === trimmed.toLocaleLowerCase())) return;
  const now = Date.now();
  await db.records.add({ id: `rec-${generateId()}`, collectionId: COACH_EQUIPMENT_COL_ID, data: { nom: trimmed }, createdAt: now, updatedAt: now });
}

export async function deleteCoachEquipment(id: string): Promise<void> {
  const record = await db.records.get(id);
  const oldName = String(record?.data?.nom || '');
  const exerciseRecords = await db.records.where('collectionId').equals(COACH_EXERCISES_COL_ID).toArray();
  for (const exercise of exerciseRecords) {
    if (exercise.deletedAt || !Array.isArray(exercise.data.equipment) || !exercise.data.equipment.includes(oldName)) continue;
    await db.records.update(exercise.id!, { 'data.equipment': exercise.data.equipment.filter((name: string) => name !== oldName), updatedAt: Date.now() });
  }
  const now = Date.now();
  await db.records.update(id, { deletedAt: now, updatedAt: now });
}

export async function renameCoachEquipment(id: string, name: string): Promise<void> {
  const trimmed = name.trim();
  if (!trimmed) return;
  const record = await db.records.get(id);
  if (!record) return;
  const oldName = String(record.data.nom || '');
  const now = Date.now();
  await db.records.update(id, { 'data.nom': trimmed, updatedAt: now });
  const exerciseRecords = await db.records.where('collectionId').equals(COACH_EXERCISES_COL_ID).toArray();
  for (const exercise of exerciseRecords) {
    if (exercise.deletedAt || !Array.isArray(exercise.data.equipment) || !exercise.data.equipment.includes(oldName)) continue;
    await db.records.update(exercise.id!, { 'data.equipment': exercise.data.equipment.map((item: string) => item === oldName ? trimmed : item), updatedAt: now });
  }
}

export async function saveCoachExercise(exercise: Omit<Exercise, 'id'> & { id?: string }): Promise<void> {
  const id = exercise.id || `exercise-${generateId()}`;
  const existing = await db.records.get(id);
  const now = Date.now();
  const { id: _exerciseId, ...data } = exercise;
  await db.records.put({ id, collectionId: COACH_EXERCISES_COL_ID, data, createdAt: existing?.createdAt || now, updatedAt: now });
  await loadExerciseCatalogue();
}

export async function deleteCoachExercise(id: string): Promise<void> {
  const usageCollections = [COACH_PROGRAMME_COL_ID, COACH_TEMPLATES_COL_ID];
  for (const collectionId of usageCollections) {
    const records = await db.records.where('collectionId').equals(collectionId).toArray();
    const isUsed = records.some(record => {
      if (record.deletedAt) return false;
      try {
        return JSON.stringify(JSON.parse(String(record.data.details_json || '{}'))).includes(`"${id}"`);
      } catch {
        return false;
      }
    });
    if (isUsed) throw new Error('Cet exercice est utilisé dans un planning ou un modèle. Remplace-le dans ces séances avant de le supprimer.');
  }
  const now = Date.now();
  await db.records.update(id, { deletedAt: now, updatedAt: now });
  await loadExerciseCatalogue();
}

/** Ensures that all required collections exist without creating records. */
export async function initializeCollections() {
  const collectionsToEnsure: CollectionSchema[] = [
    {
      id: COACH_PROGRAMME_COL_ID,
      name: 'bq-coach - programme',
      description: 'Programme hebdomadaire des entraînements (Lundi à Dimanche)',
      fields: [
        { id: 'f_jour_id', name: 'Jour ID', key: 'jour_id', type: 'number', required: true },
        { id: 'f_jour_nom', name: 'Jour', key: 'jour_nom', type: 'text', required: true },
        { id: 'f_type', name: 'Type', key: 'type', type: 'select', required: true, options: ['Renfo', 'Cardio', 'Hybride', 'Repos'] },
        { id: 'f_titre', name: 'Titre', key: 'titre', type: 'text', required: false },
        { id: 'f_details', name: 'Détails JSON', key: 'details_json', type: 'text', required: true }
      ],
      primaryFieldKey: 'jour_id',
      createdAt: Date.now(),
      updatedAt: Date.now()
    },
    {
      id: COACH_TEMPLATES_COL_ID,
      name: 'bq-coach - templates',
      description: 'Modèles de séances réutilisables (Renfo, Cardio, Hybride, Repos)',
      fields: [
        { id: 'f_tmpl_nom', name: 'Nom de la séance', key: 'nom', type: 'text', required: true },
        { id: 'f_tmpl_type', name: 'Type', key: 'type', type: 'select', required: true, options: ['Renfo', 'Cardio', 'Hybride', 'Repos'] },
        { id: 'f_tmpl_desc', name: 'Description', key: 'description', type: 'text', required: false },
        { id: 'f_tmpl_details', name: 'Détails JSON', key: 'details_json', type: 'text', required: true }
      ],
      primaryFieldKey: 'nom',
      createdAt: Date.now(),
      updatedAt: Date.now()
    },
    {
      id: COACH_SPORTS_COL_ID,
      name: 'bq-coach - sports',
      description: 'Sports personnalisables pour le suivi cardio',
      fields: [
        { id: 'fld-spnom', name: 'Nom du sport', key: 'nom', type: 'text', required: true },
        { id: 'fld-spicon', name: 'Icône', key: 'icone', type: 'text', required: false },
        { id: 'fld-spdist', name: 'Unité par défaut', key: 'unite_distance', type: 'select', required: true, options: ['km', 'm'] },
        { id: 'fld-spact', name: 'Actif', key: 'actif', type: 'boolean', required: true }
      ],
      primaryFieldKey: 'nom',
      createdAt: Date.now(),
      updatedAt: Date.now()
    },
    {
      id: COACH_EXERCISES_COL_ID,
      name: 'bq-coach - exercices personnalisés',
      description: 'Catalogue d’exercices utilisé dans les séances',
      fields: [
        { id: 'f-ex-name', name: 'Nom', key: 'name', type: 'text', required: true },
        { id: 'f-ex-short', name: 'Nom court', key: 'shortName', type: 'text', required: true },
        { id: 'f-ex-type', name: 'Type', key: 'type', type: 'select', required: true, options: ['dynamic', 'static'] },
        { id: 'f-ex-category', name: 'Groupe musculaire', key: 'category', type: 'text', required: false },
        { id: 'f-ex-primary', name: 'Muscle principal', key: 'primaryMuscle', type: 'text', required: false },
        { id: 'f-ex-secondary', name: 'Muscles secondaires', key: 'secondaryMuscles', type: 'tags', required: false },
        { id: 'f-ex-equipment', name: 'Matériel', key: 'equipment', type: 'tags', required: false },
        { id: 'f-ex-notes', name: 'Consignes', key: 'notes', type: 'text', required: false }
      ],
      primaryFieldKey: 'name',
      createdAt: Date.now(),
      updatedAt: Date.now()
    },
    {
      id: COACH_EQUIPMENT_COL_ID,
      name: 'bq-coach - matériel',
      description: 'Matériel disponible pour les exercices',
      fields: [{ id: 'f-eq-name', name: 'Nom', key: 'nom', type: 'text', required: true }],
      primaryFieldKey: 'nom',
      createdAt: Date.now(),
      updatedAt: Date.now()
    },
    {
      id: SPORT_SEANCES_COL_ID,
      name: 'bq-coach - séances renfo',
      description: 'Suivi global des séances de renforcement',
      fields: [
        { id: 'x9mes1tnp', name: 'Date', key: 'date', type: 'date', required: true },
        { id: 'tvephep5a', name: 'Nom', key: 'nom', type: 'text', required: true },
        { id: 'hru8yerca', name: 'Durée', key: 'duree', type: 'text', required: true },
        { id: '1pprvlksy', name: 'Programme', key: 'programme', type: 'text', required: false }
      ],
      primaryFieldKey: 'date',
      createdAt: Date.now(),
      updatedAt: Date.now()
    },
    {
      id: SPORT_EXERCICES_COL_ID,
      name: 'bq-coach - exercices renfo',
      description: 'Télémétrie et performance de chaque exercice',
      fields: [
        { id: '2d07nqp8k', name: 'Date', key: 'date', type: 'date', required: true },
        { id: '9q0iup0f9', name: 'Exercice', key: 'exercice', type: 'text', required: true },
        { id: 's25ugscd9', name: 'Phase', key: 'phase', type: 'select', required: true, options: ['Échauffement', 'Circuit', 'Finisseur'] },
        { id: 'szf7nj7co', name: 'Séries', key: 'series', type: 'number', required: true },
        { id: 'ctfe4fb5b', name: 'Travail', key: 'travail', type: 'number', required: true, unit: 's' },
        { id: '93azd5ih4', name: 'Repos', key: 'repos', type: 'number', required: true, unit: 's' }
      ],
      primaryFieldKey: 'date',
      createdAt: Date.now(),
      updatedAt: Date.now()
    },
    {
      id: SPORT_CARDIO_COL_ID,
      name: 'bq-coach - séances cardio',
      description: 'Course à pied - Cyclisme - Natation',
      fields: [
        { id: 'zdjcw2yvg', name: 'Date', key: 'date', type: 'date', required: true },
        { id: '8dfdrlp2n', name: 'Sport', key: 'sport', type: 'select', required: true, options: ['Course à pied', 'Cyclisme', 'Natation'] },
        { id: 'rxuakmgz7', name: 'Distance', key: 'distance', type: 'number', required: true, unit: 'km' },
        { id: '4goqyrci2', name: 'Temps', key: 'temps', type: 'text', required: true },
        { id: '3tz04j8aa', name: 'Allure', key: 'allure', type: 'text', required: false },
        { id: '4bchwi1vr', name: 'Vitesse', key: 'vitesse', type: 'number', required: false, unit: 'km/h' },
        { id: 'zq17tzw7t', name: 'Accompagné', key: 'accompagne', type: 'boolean', required: false },
        { id: '8nra88acs', name: 'Officiel', key: 'officiel', type: 'boolean', required: false },
        { id: 'd0dptov9p', name: 'Commentaire', key: 'commentaire', type: 'text', required: false }
      ],
      primaryFieldKey: 'date',
      createdAt: Date.now(),
      updatedAt: Date.now()
    }
  ];

  for (const col of collectionsToEnsure) {
    const existing = await db.collections.get(col.id);
    if (!existing) {
      await db.collections.put(col);
    } else {
      let fieldsUpdated = false;
      const existingFieldKeys = new Set(existing.fields.map((f: any) => f.key));
      const updatedFields = [...existing.fields];
      for (const field of col.fields) {
        if (!existingFieldKeys.has(field.key)) {
          updatedFields.push(field);
          fieldsUpdated = true;
        }
      }
      if (fieldsUpdated) {
        existing.fields = updatedFields;
        existing.updatedAt = Date.now();
        await db.collections.put(existing);
      }
    }
  }

  await loadExerciseCatalogue();
}

/**
 * Returns available sports from bq-coach - sports collection (deduplicated by name)
 */
export async function getCardioSports(): Promise<RecordEntry[]> {
  const recs = await db.records.where('collectionId').equals(COACH_SPORTS_COL_ID).toArray();
  const activeRecs = recs.filter(r => !r.deletedAt && r.data.actif !== false);

  const seen = new Set<string>();
  const uniqueSports: RecordEntry[] = [];
  const duplicateIdsToRemove: string[] = [];

  for (const r of activeRecs) {
    const norm = String(r.data.nom || '').trim().toLowerCase();
    if (!norm) continue;
    if (seen.has(norm)) {
      if (r.id) duplicateIdsToRemove.push(r.id);
    } else {
      seen.add(norm);
      uniqueSports.push(r);
    }
  }

  if (duplicateIdsToRemove.length > 0) {
    db.records.bulkDelete(duplicateIdsToRemove).catch(console.error);
  }

  return uniqueSports;
}

export async function addCardioSport(nom: string, uniteDistance: string = 'km', icone: string = 'activity'): Promise<RecordEntry> {
  const trimmed = nom.trim();
  const existing = await getCardioSports();
  const found = existing.find(s => String(s.data.nom || '').trim().toLowerCase() === trimmed.toLowerCase());
  if (found) {
    return found;
  }
  const newRec: RecordEntry = {
    id: `rec-${generateId()}`,
    collectionId: COACH_SPORTS_COL_ID,
    data: {
      nom: trimmed,
      icone: icone || 'activity',
      unite_distance: uniteDistance || 'km',
      actif: true
    },
    createdAt: Date.now(),
    updatedAt: Date.now()
  };
  await db.records.add(newRec);
  return newRec;
}

export async function deleteCardioSport(id: string): Promise<void> {
  await db.records.update(id, {
    deletedAt: Date.now(),
    updatedAt: Date.now()
  });
}

/**
 * Seeds default workout templates into the library.
 */
export async function seedDefaultTemplates() {
  const records: RecordEntry[] = DEFAULT_TEMPLATES.map(t => ({
    id: t.id,
    collectionId: COACH_TEMPLATES_COL_ID,
    data: {
      nom: t.nom,
      type: t.type,
      description: t.description,
      details_json: JSON.stringify(t.workout)
    },
    createdAt: Date.now(),
    updatedAt: Date.now()
  }));

  await db.records.bulkPut(records);
}

/**
 * Returns all workout templates from the library.
 */
export async function getWorkoutTemplates(): Promise<RecordEntry[]> {
  const records = await db.records.where('collectionId').equals(COACH_TEMPLATES_COL_ID).toArray();
  return records.filter(r => !r.deletedAt);
}

/**
 * Saves (create or update) a workout template in the library.
 */
export async function saveWorkoutTemplate(template: {
  id?: string;
  nom: string;
  type: string;
  description?: string;
  workout: DayWorkout;
}): Promise<RecordEntry> {
  const recordId = template.id || `rec-${generateId()}`;
  const existing = await db.records.get(recordId);
  const record: RecordEntry = {
    id: recordId,
    collectionId: COACH_TEMPLATES_COL_ID,
    data: {
      nom: template.nom,
      type: template.type,
      description: template.description || '',
      details_json: JSON.stringify(template.workout)
    },
    createdAt: existing?.createdAt || Date.now(),
    updatedAt: Date.now()
  };

  await db.records.put(record);
  return record;
}

/**
 * Soft deletes a workout template.
 */
export async function deleteWorkoutTemplate(templateId: string): Promise<void> {
  await db.records.update(templateId, {
    deletedAt: Date.now(),
    updatedAt: Date.now()
  });
}

/**
 * Populates the default 7-day schedule from DEFAULT_WORKOUTS
 */
export async function seedDefaultWeeklyProgramme() {
  const daysOrder = [1, 2, 3, 4, 5, 6, 0]; // Lundi to Dimanche
  const rawWorkouts = DEFAULT_WORKOUTS;

  for (const dayId of daysOrder) {
    const workoutData = rawWorkouts[String(dayId)] || { type: 'rest' };
    const dayName = DAYS_NAMES[dayId];
    let title = '';
    if (workoutData.strength?.title) title = workoutData.strength.title;
    else if (workoutData.cardio?.title) title = workoutData.cardio.title;

    let typeLabel = 'Repos';
    if (workoutData.type === 'strength') typeLabel = 'Renfo';
    else if (workoutData.type === 'cardio') typeLabel = 'Cardio';
    else if (workoutData.type === 'hybrid') typeLabel = 'Hybride';

    const record: RecordEntry = {
      id: COACH_PROGRAM_RECORD_IDS[dayId] || `rec-${generateId()}`,
      collectionId: COACH_PROGRAMME_COL_ID,
      data: {
        jour_id: dayId,
        jour_nom: dayName,
        type: typeLabel,
        titre: title,
        details_json: JSON.stringify(workoutData)
      },
      createdAt: Date.now(),
      updatedAt: Date.now()
    };

    await db.records.put(record);
  }
}

/**
 * Returns the 7-day programme mapped by day ID (0 to 6).
 */
export async function getWeeklyProgramme(): Promise<Record<number, DayWorkout>> {
  const records = await db.records.where('collectionId').equals(COACH_PROGRAMME_COL_ID).toArray();
  const programme: Record<number, DayWorkout> = {};
  const latestRecordByDay = new Map<number, RecordEntry>();

  // Initialize with rest defaults
  for (let i = 0; i <= 6; i++) {
    programme[i] = { type: 'rest' };
  }

  // Older versions could create a second record for a day when its ID differed
  // from the hard-coded ID. Pick the most recently saved record in that case.
  for (const rec of records) {
    if (rec.deletedAt) continue;
    const dayId = Number(rec.data.jour_id);
    if (Number.isNaN(dayId) || !rec.data.details_json) continue;
    const previous = latestRecordByDay.get(dayId);
    if (!previous || (rec.updatedAt || rec.createdAt || 0) >= (previous.updatedAt || previous.createdAt || 0)) {
      latestRecordByDay.set(dayId, rec);
    }
  }

  for (const [dayId, rec] of latestRecordByDay) {
    try {
      programme[dayId] = JSON.parse(rec.data.details_json) as DayWorkout;
    } catch (e) {
      console.error(`Erreur de parsing JSON pour le jour ${dayId}:`, e);
    }
  }

  return programme;
}

/**
 * Saves a day's workout configuration.
 */
export async function saveDayWorkout(dayId: number, workout: DayWorkout) {
  let title = '';
  if (workout.strength?.title) title = workout.strength.title;
  else if (workout.cardio?.title) title = workout.cardio.title;

  let typeLabel = 'Repos';
  if (workout.type === 'strength') typeLabel = 'Renfo';
  else if (workout.type === 'cardio') typeLabel = 'Cardio';
  else if (workout.type === 'hybrid') typeLabel = 'Hybride';

  const dayName = DAYS_NAMES[dayId];
  const matchingRecords = (await db.records.where('collectionId').equals(COACH_PROGRAMME_COL_ID).toArray())
    .filter(record => !record.deletedAt && Number(record.data.jour_id) === dayId);
  const now = Date.now();
  const data = {
    jour_id: dayId,
    jour_nom: dayName,
    type: typeLabel,
    titre: title,
    details_json: JSON.stringify(workout)
  };

  if (matchingRecords.length) {
    // Update every legacy duplicate so none can shadow the newly saved workout.
    await db.records.bulkPut(matchingRecords.map(record => ({
      ...record,
      data,
      updatedAt: now
    })));
    return;
  }

  const record: RecordEntry = {
    id: COACH_PROGRAM_RECORD_IDS[dayId] || `rec-${generateId()}`,
    collectionId: COACH_PROGRAMME_COL_ID,
    data,
    createdAt: now,
    updatedAt: now
  };

  await db.records.put(record);
}

/**
 * Formats seconds into HH:MM:SS
 */
export function formatHHMMSS(sec: number): string {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/**
 * Formats seconds into MM:SS
 */
export function formatMMSS(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/**
 * Logs a completed strength session into bq-metrics collections:
 * 1. Sport - Renforcement musculaire - Séances (overview)
 * 2. Sport - Renforcement musculaire - Exercices (telemetry per exercise)
 */
export async function logCompletedStrengthWorkout(
  workoutTitle: string,
  durationSeconds: number,
  sessionDetails?: DayWorkout
) {
  const todayStr = new Date().toISOString().split('T')[0];

  // 1. Overview Record
  const sessionRecord: RecordEntry = {
    id: `rec-${generateId()}`,
    collectionId: SPORT_SEANCES_COL_ID,
    data: {
      date: todayStr,
      nom: workoutTitle,
      duree: formatHHMMSS(durationSeconds),
      programme: sessionDetails ? JSON.stringify(sessionDetails) : ''
    },
    createdAt: Date.now(),
    updatedAt: Date.now()
  };
  await db.records.add(sessionRecord);

  // 2. Exercise Granular Telemetry Records
  if (sessionDetails?.strength) {
    const strength = sessionDetails.strength;
    const telemetryRecords: RecordEntry[] = [];

    // Warmup
    if (strength.warmup?.exerciseId) {
      const exName = exercisesMap.value[strength.warmup.exerciseId]?.name || strength.warmup.exerciseId;
      telemetryRecords.push({
        id: `rec-${generateId()}`,
        collectionId: SPORT_EXERCICES_COL_ID,
        data: {
          date: todayStr,
          exercice: exName,
          phase: 'Échauffement',
          series: 1,
          travail: strength.warmup.workDuration,
          repos: strength.warmup.restDuration
        },
        createdAt: Date.now(),
        updatedAt: Date.now()
      });
    }

    // Circuit
    if (strength.exercises) {
      for (const ex of strength.exercises) {
        const exName = exercisesMap.value[ex.exerciseId]?.name || ex.exerciseId;
        telemetryRecords.push({
          id: `rec-${generateId()}`,
          collectionId: SPORT_EXERCICES_COL_ID,
          data: {
            date: todayStr,
            exercice: exName,
            phase: 'Circuit',
            series: strength.sets || 1,
            travail: ex.workDuration,
            repos: ex.restDuration
          },
          createdAt: Date.now(),
          updatedAt: Date.now()
        });
      }
    }

    // Finisher
    if (strength.finisher) {
      for (const ex of strength.finisher) {
        const exName = exercisesMap.value[ex.exerciseId]?.name || ex.exerciseId;
        telemetryRecords.push({
          id: `rec-${generateId()}`,
          collectionId: SPORT_EXERCICES_COL_ID,
          data: {
            date: todayStr,
            exercice: exName,
            phase: 'Finisseur',
            series: ex.sets || 1,
            travail: ex.workDuration,
            repos: ex.restDuration
          },
          createdAt: Date.now(),
          updatedAt: Date.now()
        });
      }
    }

    if (telemetryRecords.length > 0) {
      await db.records.bulkAdd(telemetryRecords);
    }
  }
}

/**
 * Generates an automatic readable description of a cardio session based on its blocks,
 * e.g., "30' à 5:40 + 4x500m à 4:00 + 10' à 6:00"
 */
export function generateCardioDetail(cardio?: CardioWorkout | null): string {
  if (!cardio) return '';
  if (cardio.detail && cardio.detail.trim()) return cardio.detail.trim();

  const parts: string[] = [];

  // 1. Échauffement
  if (cardio.warmup) {
    const wSec = cardio.warmup.workDuration || 0;
    const wMin = Math.round(wSec / 60);
    const timeStr = wMin >= 1 ? `${wMin}'` : `${wSec}"`;
    const distStr = cardio.warmup.distanceM ? `${cardio.warmup.distanceM}m` : '';
    const label = distStr || timeStr;
    const allureStr = cardio.warmup.allure ? ` à ${cardio.warmup.allure}` : '';
    parts.push(`${label}${allureStr}`);
  }

  // 2. Intervalles / Circuit principal
  if (cardio.exercises && cardio.exercises.length > 0) {
    const sets = cardio.sets || 1;
    const exParts = cardio.exercises.map((ex: CircuitExercise) => {
      const distStr = ex.distanceM ? `${ex.distanceM}m` : '';
      const workMin = ex.workDuration >= 60 ? `${Math.round(ex.workDuration / 60)}'` : `${ex.workDuration}"`;
      const target = distStr || workMin;
      const allureStr = ex.allure ? ` à ${ex.allure}` : '';
      const restStr = ex.restDuration ? ` (r:${ex.restDuration}")` : '';
      return `${target}${allureStr}${restStr}`;
    }).join(' + ');

    if (sets > 1) {
      parts.push(`${sets}x(${exParts})`);
    } else {
      parts.push(exParts);
    }
  }

  // 3. Finisseur / Retour au calme
  if (cardio.finisher && cardio.finisher.length > 0) {
    const finParts = cardio.finisher.map((f: FinisherExercise) => {
      const fSec = f.workDuration || 0;
      const fMin = Math.round(fSec / 60);
      const timeStr = fMin >= 1 ? `${fMin}'` : `${fSec}"`;
      const distStr = f.distanceM ? `${f.distanceM}m` : '';
      const label = distStr || timeStr;
      const allureStr = f.allure ? ` à ${f.allure}` : '';
      return `${label}${allureStr}`;
    }).join(' + ');
    parts.push(finParts);
  }

  if (parts.length > 0) {
    return parts.join(' + ');
  }

  // Fallback sur le titre ou les notes
  return cardio.title || 'Séance cardio';
}

/**
 * Estimates or returns the target distance in km for a cardio session.
 */
export function estimateCardioDistance(cardio?: CardioWorkout | null): number {
  if (!cardio) return 5.0;
  if (cardio.distanceKm && cardio.distanceKm > 0) {
    return Number(cardio.distanceKm);
  }

  // Si des distances métriques sont indiquées dans les blocs
  let totalMeters = 0;
  if (cardio.warmup?.distanceM) totalMeters += cardio.warmup.distanceM;
  if (cardio.exercises) {
    const sets = cardio.sets || 1;
    for (const ex of cardio.exercises) {
      if (ex.distanceM) totalMeters += ex.distanceM * sets;
    }
  }
  if (cardio.finisher) {
    for (const fin of cardio.finisher) {
      if (fin.distanceM) totalMeters += fin.distanceM * (fin.sets || 1);
    }
  }
  if (totalMeters > 0) {
    return Number((totalMeters / 1000).toFixed(2));
  }

  // Estimation standard basée sur la durée et le sport
  const minutes = cardio.durationMinutes || 30;
  if (cardio.exerciseId === 'rec-lwvqnude2') {
    return Number((minutes * (22 / 60)).toFixed(1)); // ~22 km/h
  } else {
    return Number((minutes * (10 / 60)).toFixed(1)); // ~10 km/h
  }
}

/**
 * Logs a manual cardio session into Sport - Cardio
 */
export async function logCompletedCardio(
  sport: string,
  distanceKm: number,
  durationValue: number | string,
  comment: string,
  allure: string = '',
  vitesse: number | null = null,
  accompagne: boolean = false,
  officiel: boolean = false,
  dateStr?: string
) {
  const chosenDate = dateStr || new Date().toISOString().split('T')[0];
  let tempsFormatted = '';
  if (typeof durationValue === 'string' && durationValue.includes(':')) {
    tempsFormatted = durationValue;
  } else {
    const durationSec = Number(durationValue) * 60;
    tempsFormatted = formatHHMMSS(durationSec);
  }

  const record: RecordEntry = {
    id: `rec-${generateId()}`,
    collectionId: SPORT_CARDIO_COL_ID,
    data: {
      date: chosenDate,
      sport: sport,
      distance: distanceKm,
      temps: tempsFormatted,
      allure: allure,
      vitesse: vitesse,
      accompagne: accompagne,
      officiel: officiel,
      commentaire: comment
    },
    createdAt: Date.now(),
    updatedAt: Date.now()
  };

  await db.records.add(record);
}

/**
 * Returns recent completed workouts from Séances and Cardio.
 */
export async function getRecentWorkouts(): Promise<Array<{
  id: string;
  date: string;
  type: 'renfo' | 'cardio';
  titre: string;
  details: string;
}>> {
  const renfoRecs = await db.records.where('collectionId').equals(SPORT_SEANCES_COL_ID).toArray();
  const cardioRecs = await db.records.where('collectionId').equals(SPORT_CARDIO_COL_ID).toArray();

  const list: Array<{
    id: string;
    date: string;
    type: 'renfo' | 'cardio';
    titre: string;
    details: string;
  }> = [];

  for (const r of renfoRecs) {
    if (r.deletedAt) continue;
    list.push({
      id: r.id || '',
      date: String(r.data.date || ''),
      type: 'renfo',
      titre: String(r.data.nom || 'Séance de renforcement'),
      details: `Durée : ${r.data.duree || 'N/A'}`
    });
  }

  for (const r of cardioRecs) {
    if (r.deletedAt) continue;
    list.push({
      id: r.id || '',
      date: String(r.data.date || ''),
      type: 'cardio',
      titre: `${r.data.sport || 'Cardio'} - ${r.data.commentaire || 'Séance'}`,
      details: `${r.data.distance || 0} km en ${r.data.temps || 'N/A'}`
    });
  }

  return list.sort((a, b) => b.date.localeCompare(a.date));
}

/**
 * Generates initial demo / default schedule data
 */
export async function generateDemoData() {
  await initializeCollections();
  const now = Date.now();
  await db.records.bulkPut(DEFAULT_EXERCISES.map(exercise => ({
    id: exercise.id,
    collectionId: COACH_EXERCISES_COL_ID,
    data: { name: exercise.name, shortName: exercise.shortName, type: exercise.type, category: exercise.category, primaryMuscle: exercise.primaryMuscle, secondaryMuscles: exercise.secondaryMuscles, equipment: exercise.equipment, notes: exercise.notes },
    createdAt: now,
    updatedAt: now
  })));

  const equipment = [...new Set(DEFAULT_EXERCISES.flatMap(exercise => exercise.equipment))];
  await db.records.bulkPut(equipment.map((nom, index) => ({
    id: `demo-equipment-${index}`,
    collectionId: COACH_EQUIPMENT_COL_ID,
    data: { nom },
    createdAt: now + index,
    updatedAt: now + index
  })));

  await db.records.bulkPut([
    { id: 'demo-sport-running', collectionId: COACH_SPORTS_COL_ID, data: { nom: 'Course à pied', icone: 'running', unite_distance: 'km', actif: true }, createdAt: now, updatedAt: now },
    { id: 'demo-sport-cycling', collectionId: COACH_SPORTS_COL_ID, data: { nom: 'Cyclisme', icone: 'cycling', unite_distance: 'km', actif: true }, createdAt: now + 1, updatedAt: now + 1 },
    { id: 'demo-sport-swimming', collectionId: COACH_SPORTS_COL_ID, data: { nom: 'Natation', icone: 'swimming', unite_distance: 'm', actif: true }, createdAt: now + 2, updatedAt: now + 2 }
  ]);
  await seedDefaultTemplates();
  await seedDefaultWeeklyProgramme();
  await loadExerciseCatalogue();
}
