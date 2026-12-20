<script setup lang="ts">
import { ref, onMounted } from 'vue';
import { db, type RecordEntry } from '../db/index';
import { syncEngine } from '../db/google-drive';
import { generateDemoData, initializeCollections, getCardioSports, addCardioSport, deleteCardioSport, getCoachEquipment, addCoachEquipment, deleteCoachEquipment, renameCoachEquipment, loadExerciseCatalogue, saveCoachExercise, deleteCoachExercise } from '../db/queries';
import type { Exercise } from '../types';
import BaseSettings from '@bq/theme/BaseSettings.vue';
import { Activity, Plus, Trash2, Copy, Dumbbell, Pencil, X, Check, Edit2 } from '@lucide/vue';
import { useToast } from '@bq/theme/useToast';
import { duplicateRecord } from '@bq/theme/duplicateRecord';

const emit = defineEmits(['data-updated']);
const toast = useToast();

const isDbEmpty = ref(true);
const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID;

// Sports State
const sports = ref<RecordEntry[]>([]);
const equipment = ref<RecordEntry[]>([]);
const exercises = ref<Exercise[]>([]);
const newSportName = ref('');
const newSportUnit = ref<'km' | 'm'>('km');
const newEquipmentName = ref('');
const editingEquipmentId = ref<string | null>(null);
const equipmentEditName = ref('');
const editingSportId = ref<string | null>(null);
const sportEditName = ref('');
const sportEditUnit = ref<'km' | 'm'>('km');
const showExerciseModal = ref(false);
const editingExerciseId = ref<string | null>(null);
const exerciseForm = ref<Exercise>({ id: '', name: '', shortName: '', type: 'dynamic', category: '', primaryMuscle: '', secondaryMuscles: [], equipment: [], notes: '' });

const loadSports = async () => {
  sports.value = await getCardioSports();
};

const loadCustomData = async () => {
  [exercises.value, equipment.value] = await Promise.all([loadExerciseCatalogue(), getCoachEquipment()]);
};

const checkDbStatus = async () => {
  const count = await db.records.count();
  isDbEmpty.value = count === 0;
};

onMounted(async () => {
  await checkDbStatus();
  await loadSports();
  await loadCustomData();
});

const handleDataUpdated = async () => {
  await checkDbStatus();
  await loadSports();
  await loadCustomData();
  emit('data-updated');
};

const handleClearDatabase = async () => {
  await initializeCollections();
  await checkDbStatus();
  await loadSports();
  await loadCustomData();
  emit('data-updated');
};

const handleGenerateDemo = async () => {
  await generateDemoData();
  await checkDbStatus();
  await loadSports();
  await loadCustomData();
  emit('data-updated');
};

const handleAddSport = async () => {
  const name = newSportName.value.trim();
  if (!name) return;

  try {
    await addCardioSport(name, newSportUnit.value);
    newSportName.value = '';
    await loadSports();
    toast.success(`Sport "${name}" ajouté !`);
    emit('data-updated');
  } catch (err) {
    console.error('Erreur ajout sport:', err);
    toast.error("Erreur lors de l'ajout du sport.");
  }
};

const handleDeleteSport = async (id: string, name: string) => {
  try {
    await deleteCardioSport(id);
    await loadSports();
    toast.success(`Sport "${name}" supprimé.`);
    emit('data-updated');
  } catch (err) {
    console.error('Erreur suppression sport:', err);
    toast.error("Erreur lors de la suppression du sport.");
  }
};

const handleDuplicateSport = async (sport: RecordEntry) => {
  await duplicateRecord(db, sport, { nom: `${sport.data.nom} (copie)` });
  await loadSports();
  toast.success('Sport dupliqué.');
  emit('data-updated');
};

const openEditSport = (sport: RecordEntry) => {
  editingSportId.value = sport.id || null;
  sportEditName.value = String(sport.data.nom || '');
  sportEditUnit.value = sport.data.unite_distance === 'm' ? 'm' : 'km';
};

const handleSaveSport = async () => {
  if (!editingSportId.value || !sportEditName.value.trim()) return;
  await db.records.update(editingSportId.value, { data: { nom: sportEditName.value.trim(), unite_distance: sportEditUnit.value, icone: 'activity', actif: true }, updatedAt: Date.now() });
  editingSportId.value = null;
  await loadSports();
  toast.success('Sport modifié.');
  emit('data-updated');
};

const handleAddEquipment = async () => {
  if (!newEquipmentName.value.trim()) return;
  await addCoachEquipment(newEquipmentName.value);
  newEquipmentName.value = '';
  await loadCustomData();
  toast.success('Matériel ajouté.');
};

const handleDeleteEquipment = async (item: RecordEntry) => {
  await deleteCoachEquipment(item.id!);
  await loadCustomData();
  toast.success('Matériel supprimé du catalogue.');
};

const openEditEquipment = (item: RecordEntry) => {
  editingEquipmentId.value = item.id || null;
  equipmentEditName.value = String(item.data.nom || '');
};

const handleSaveEquipment = async () => {
  if (!editingEquipmentId.value || !equipmentEditName.value.trim()) return;
  await renameCoachEquipment(editingEquipmentId.value, equipmentEditName.value);
  editingEquipmentId.value = null;
  equipmentEditName.value = '';
  await loadCustomData();
  toast.success('Matériel modifié.');
};

const openAddExercise = () => {
  editingExerciseId.value = null;
  exerciseForm.value = { id: '', name: '', shortName: '', type: 'dynamic', category: '', primaryMuscle: '', secondaryMuscles: [], equipment: [], notes: '' };
  showExerciseModal.value = true;
};

const openEditExercise = (exercise: Exercise) => {
  editingExerciseId.value = exercise.id;
  exerciseForm.value = { ...exercise, secondaryMuscles: [...exercise.secondaryMuscles], equipment: [...exercise.equipment] };
  showExerciseModal.value = true;
};

const handleSaveExercise = async () => {
  const name = exerciseForm.value.name.trim();
  if (!name) return;
  await saveCoachExercise({
    ...exerciseForm.value,
    id: editingExerciseId.value || undefined,
    name,
    shortName: exerciseForm.value.shortName.trim() || name,
    category: exerciseForm.value.category.trim(),
    primaryMuscle: exerciseForm.value.primaryMuscle.trim(),
    secondaryMuscles: exerciseForm.value.secondaryMuscles.map(value => value.trim()).filter(Boolean),
    equipment: [...exerciseForm.value.equipment],
    notes: exerciseForm.value.notes.trim()
  });
  showExerciseModal.value = false;
  await loadCustomData();
  toast.success(editingExerciseId.value ? 'Exercice modifié.' : 'Exercice ajouté.');
};

const handleDeleteExercise = async (exercise: Exercise) => {
  try {
    await deleteCoachExercise(exercise.id);
    await loadCustomData();
    toast.success('Exercice supprimé du catalogue.');
  } catch (error: any) {
    toast.warning(error?.message || 'Impossible de supprimer cet exercice.');
  }
};
</script>

<template>
  <BaseSettings
    :db="db"
    :syncEngine="syncEngine"
    :clientId="clientId"
    :isDbEmpty="isDbEmpty"
    exportFileNamePrefix="bq-coach"
    @data-updated="handleDataUpdated"
    @clear-database="handleClearDatabase"
    @generate-demo="handleGenerateDemo"
  >
    <!-- Sports Management Custom Slot -->
    <div class="custom-settings-content">
      <div class="card glass catalog-card mb-4">
        <div class="card-header"><div class="icon-wrapper primary"><Dumbbell class="icon" /></div><h2>Matériel disponible</h2></div>
        <p class="card-desc">Gère le matériel et associe-le à tes exercices pour afficher les besoins de chaque séance.</p>
        <div class="sports-form-row">
          <input v-model="newEquipmentName" class="input sport-name-input" placeholder="Ex. haltères, élastique, banc" @keyup.enter="handleAddEquipment" />
          <button class="btn btn-primary add-sport-btn" :disabled="!newEquipmentName.trim()" title="Ajouter le matériel" @click="handleAddEquipment"><Plus :size="16" /></button>
        </div>
        <div class="catalog-list">
          <div v-for="item in equipment" :key="item.id" class="catalog-row">
            <template v-if="editingEquipmentId === item.id"><input v-model="equipmentEditName" class="input equipment-edit-input" @keyup.enter="handleSaveEquipment" /><button class="action-btn edit" title="Enregistrer" @click="handleSaveEquipment"><Check :size="14" /></button><button class="action-btn" title="Annuler" @click="editingEquipmentId = null"><X :size="14" /></button></template>
            <template v-else><span>{{ item.data.nom }}</span><div class="flex-row gap-1"><button class="action-btn edit" title="Modifier" @click="openEditEquipment(item)"><Edit2 :size="14" /></button><button class="action-btn delete" title="Supprimer" @click="handleDeleteEquipment(item)"><Trash2 :size="14" /></button></div></template>
          </div>
          <p v-if="!equipment.length" class="text-muted text-sm">Aucun matériel défini.</p>
        </div>
      </div>

      <div class="card glass catalog-card mb-4">
        <div class="catalog-heading"><div><div class="card-header"><div class="icon-wrapper secondary"><Activity class="icon" /></div><h2>Catalogue d’exercices</h2></div><p class="card-desc">Ajoute ou adapte les exercices proposés dans le planning et le lecteur de séance.</p></div><button class="btn btn-primary btn-sm" @click="openAddExercise"><Plus :size="14" /> Nouvel exercice</button></div>
        <div class="exercise-catalog-list">
          <div v-for="exercise in exercises" :key="exercise.id" class="exercise-catalog-row">
            <div><strong>{{ exercise.name }}</strong><span class="text-muted text-xs">{{ exercise.primaryMuscle || exercise.category }}<template v-if="exercise.equipment.length"> · {{ exercise.equipment.join(', ') }}</template></span></div>
            <div class="flex-row gap-1"><button class="action-btn edit" title="Modifier" @click="openEditExercise(exercise)"><Pencil :size="14" /></button><button class="action-btn delete" title="Supprimer" @click="handleDeleteExercise(exercise)"><Trash2 :size="14" /></button></div>
          </div>
        </div>
      </div>

      <div class="card glass sports-card">
        <div class="card-header">
          <div class="icon-wrapper primary">
            <Activity class="icon" />
          </div>
          <h2>Sports cardio personnalisés</h2>
        </div>
        <p class="card-desc">
          Configure les disciplines sportives proposées lors de l'enregistrement de tes séances cardio.
        </p>

        <!-- Form Add Sport -->
        <div class="sports-form-row">
          <input 
            v-model="newSportName" 
            type="text" 
            placeholder="Ex: Rameur, Natation, Escalade..." 
            class="input sport-name-input"
            @keyup.enter="handleAddSport"
          />
          <select v-model="newSportUnit" class="select sport-unit-select">
            <option value="km">km</option>
            <option value="m">m</option>
          </select>
          <button 
            @click="handleAddSport" 
            class="btn btn-primary add-sport-btn"
            title="Ajouter ce sport"
            :disabled="!newSportName.trim()"
          >
            <Plus :size="16" />
          </button>
        </div>

        <!-- Sports List -->
        <div v-if="sports.length === 0" class="text-muted text-center py-3 text-sm">
          Aucun sport enregistré. Ajoute tes disciplines favorites.
        </div>

        <div v-else class="sports-list flex-col gap-2">
          <div 
            v-for="s in sports" 
            :key="s.id" 
            class="card glass p-3 flex-row justify-between align-center sport-item"
          >
            <div class="flex-row align-center gap-2">
              <template v-if="editingSportId === s.id"><input v-model="sportEditName" class="input sport-edit-input" /><select v-model="sportEditUnit" class="select sport-unit-select"><option value="km">km</option><option value="m">m</option></select><button class="action-btn edit" title="Enregistrer" @click="handleSaveSport"><Check :size="14" /></button><button class="action-btn" title="Annuler" @click="editingSportId = null"><X :size="14" /></button></template>
              <template v-else><span class="font-bold text-sm">{{ s.data.nom }}</span>
              <span class="badge badge-neutral text-xs">{{ s.data.unite_distance || 'km' }}</span>
              <button @click="openEditSport(s)" class="action-btn edit" title="Modifier ce sport"><Edit2 :size="14" /></button></template>
            </div>
            <button 
              @click="handleDuplicateSport(s)"
              class="action-btn duplicate"
              title="Dupliquer ce sport"
            >
              <Copy :size="14" />
            </button>
            <button
              @click="handleDeleteSport(s.id!, s.data.nom)" 
              class="action-btn delete" 
              title="Supprimer ce sport"
            >
              <Trash2 :size="14" />
            </button>
          </div>
        </div>
      </div>
    </div>
  </BaseSettings>
  <div v-if="showExerciseModal" class="modal-overlay" @click.self="showExerciseModal = false">
    <section class="modal-container exercise-modal">
      <div class="modal-header"><h3>{{ editingExerciseId ? 'Modifier l’exercice' : 'Nouvel exercice' }}</h3><button class="modal-close" @click="showExerciseModal = false"><X :size="20" /></button></div>
      <div class="modal-body exercise-form-grid">
        <label class="form-group"><span>Nom *</span><input v-model="exerciseForm.name" class="input" /></label>
        <label class="form-group"><span>Nom court</span><input v-model="exerciseForm.shortName" class="input" /></label>
        <label class="form-group"><span>Type</span><select v-model="exerciseForm.type" class="select"><option value="dynamic">Dynamique</option><option value="static">Statique</option></select></label>
        <label class="form-group"><span>Groupe musculaire</span><input v-model="exerciseForm.category" class="input" placeholder="Ex. push, jambes" /></label>
        <label class="form-group"><span>Muscle principal</span><input v-model="exerciseForm.primaryMuscle" class="input" /></label>
        <label class="form-group"><span>Muscles secondaires (séparés par des virgules)</span><input :value="exerciseForm.secondaryMuscles.join(', ')" class="input" @input="exerciseForm.secondaryMuscles = ($event.target as HTMLInputElement).value.split(',').map(value => value.trim()).filter(Boolean)" /></label>
        <fieldset class="equipment-picker"><legend>Matériel nécessaire</legend><label v-for="item in equipment" :key="item.id" class="equipment-option"><input v-model="exerciseForm.equipment" type="checkbox" :value="item.data.nom" /> {{ item.data.nom }}</label><span v-if="!equipment.length" class="text-muted text-xs">Ajoute du matériel dans les paramètres avant de le sélectionner.</span></fieldset>
        <label class="form-group"><span>Consignes</span><textarea v-model="exerciseForm.notes" class="input" rows="3" /></label>
      </div>
      <div class="modal-footer"><button class="btn btn-neutral" @click="showExerciseModal = false">Annuler</button><button class="btn btn-primary" :disabled="!exerciseForm.name.trim()" @click="handleSaveExercise"><Check :size="14" /> Enregistrer</button></div>
    </section>
  </div>
</template>

<style scoped lang="scss">
.custom-settings-content {
  margin-top: 2.5rem;
  width: 100%;
}

.sports-card {
  padding: 1.5rem;
  max-width: 520px;
  margin: 0 auto;
}
.catalog-card { padding: 1.5rem; width: 100%; }
.catalog-heading { display: flex; justify-content: space-between; align-items: flex-start; gap: 1rem; }
.catalog-list, .exercise-catalog-list { display: flex; flex-direction: column; gap: .45rem; }
.catalog-row, .exercise-catalog-row { display: flex; align-items: center; justify-content: space-between; gap: .75rem; border-top: 1px solid var(--border-color); padding: .6rem 0; }
.exercise-catalog-row > div:first-child { display: flex; flex-direction: column; gap: .2rem; }
.exercise-form-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: .8rem; }
.exercise-form-grid > .form-group, .equipment-picker { min-width: 0; }
.exercise-form-grid .form-group { display: flex; flex-direction: column; gap: .35rem; }
.equipment-picker { grid-column: 1 / -1; display: flex; flex-wrap: wrap; gap: .5rem 1rem; border: 1px solid var(--border-color); border-radius: var(--radius-sm); padding: .75rem; }
.equipment-picker legend { padding: 0 .25rem; font-size: .8rem; font-weight: 700; }
.equipment-option { display: flex; align-items: center; gap: .4rem; font-size: .85rem; }
.exercise-form-grid > .form-group:last-child { grid-column: 1 / -1; }
@media(max-width: 600px) { .catalog-heading { flex-direction: column; align-items: stretch; } .exercise-form-grid { grid-template-columns: 1fr; } }

.card-header {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  margin-bottom: 0.5rem;

  h2 {
    font-size: 1.15rem;
    font-weight: 700;
    margin: 0;
    line-height: 1.2;
    display: flex;
    align-items: center;
  }
}

.icon-wrapper {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  border-radius: var(--radius-sm, 6px);
  flex-shrink: 0;

  &.primary {
    background-color: color-mix(in srgb, var(--color-primary) 10%, transparent);
    color: var(--color-primary);
  }

  .icon {
    width: 20px;
    height: 20px;
  }
}

.card-desc {
  color: var(--color-text-sub);
  font-size: 0.85rem;
  line-height: 1.5;
  margin-top: 0;
  margin-bottom: 1.5rem;
}

.sports-form-row {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  margin-bottom: 1.5rem;
  width: 100%;
}

.sport-name-input, .sport-edit-input, .equipment-edit-input {
  flex: 1;
  min-width: 0;
}

.sport-unit-select {
  width: 75px !important;
  flex: 0 0 75px;
  padding: 0.65rem 0.5rem 0.65rem 0.75rem !important;
}

.add-sport-btn {
  width: 38px;
  height: 38px;
  padding: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.sports-list {
  width: 100%;
}

.sport-item {
  transition: var(--transition);
}
</style>
