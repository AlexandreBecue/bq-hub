<script setup lang="ts">
import { ref, onMounted, computed } from 'vue';
import { db, generateId, type RecordEntry } from '../db/index';
import { 
  LESSIVES_COL_ID, 
  getClothesRecords, 
  getLessivesRecords, 
  formatToFrenchDate 
} from '../db/queries';
import { Plus, X, Calendar, Trash2, ShieldAlert, Archive, Check, Edit2, Clock, Info, Copy } from '@lucide/vue';
import { useToast } from '@bq/theme/useToast';

const emit = defineEmits(['data-updated']);
const toast = useToast();

const clothes = ref<RecordEntry[]>([]);
const lessives = ref<RecordEntry[]>([]);
const isLoading = ref(true);

const showAddModal = ref(false);
const showHowItWorks = ref(false);
const editingLessiveId = ref<string | null>(null);

// New Laundry Form State
const dateSaisie = ref(new Date().toISOString().split('T')[0]);
const selectedGarments = ref<string[]>([]);
const makeAvailableImmediately = ref(false); // option to bypass drying delay

const loadData = async () => {
  isLoading.value = true;
  try {
    clothes.value = await getClothesRecords();
    lessives.value = await getLessivesRecords();
  } catch (err) {
    console.error(err);
  } finally {
    isLoading.value = false;
  }
};

const duplicateLessive = async (record: RecordEntry) => {
  const now = Date.now();
  await db.records.add({ id: `rec-${generateId()}`, collectionId: LESSIVES_COL_ID, data: JSON.parse(JSON.stringify(record.data)), createdAt: now, updatedAt: now });
  toast.success('Lessive dupliquée.');
  emit('data-updated');
  await loadData();
};

onMounted(() => {
  loadData();
});

// Segment garments into:
// 1. Wet/Linge Sale (is_available === false) - highly likely to be washed
// 2. Already available (is_available !== false)
const clothesSortedByLikelihood = computed(() => {
  const unavailable = clothes.value.filter(c => c.data.is_available === false);
  const available = clothes.value.filter(c => c.data.is_available !== false);
  return {
    unavailable,
    available
  };
});

// Toggle garment in laundry selection
const toggleGarment = (id: string) => {
  const idx = selectedGarments.value.indexOf(id);
  if (idx > -1) {
    selectedGarments.value.splice(idx, 1);
  } else {
    selectedGarments.value.push(id);
  }
};

const selectAllUnavailable = () => {
  selectedGarments.value = clothesSortedByLikelihood.value.unavailable.map(c => c.id!);
};

const deselectAll = () => {
  selectedGarments.value = [];
};

const openAddModal = () => {
  editingLessiveId.value = null;
  dateSaisie.value = new Date().toISOString().split('T')[0];
  selectedGarments.value = [];
  makeAvailableImmediately.value = false;
  showAddModal.value = true;
};

const openEditLessive = (les: RecordEntry) => {
  editingLessiveId.value = les.id || null;
  dateSaisie.value = les.data.date || new Date().toISOString().split('T')[0];
  selectedGarments.value = [...(les.data.vetements_laves || [])];
  makeAvailableImmediately.value = false;
  showAddModal.value = true;
};

// Add / Edit Laundry Event
const handleAddLessive = async () => {
  if (selectedGarments.value.length === 0) return;

  try {
    const now = Date.now();

    if (editingLessiveId.value) {
      await db.records.update(editingLessiveId.value, {
        data: {
          date: dateSaisie.value,
          vetements_laves: [...selectedGarments.value]
        },
        updatedAt: now
      });
      toast.success('Lessive modifiée avec succès !');
    } else {
      // 1. Add historical Lessive record
      const newRecord: RecordEntry = {
        id: `rec-${generateId()}`,
        collectionId: LESSIVES_COL_ID,
        data: {
          date: dateSaisie.value,
          vetements_laves: [...selectedGarments.value]
        },
        createdAt: now,
        updatedAt: now
      };

      await db.records.add(newRecord);

      // 2. Update washed clothes availability state
      for (const id of selectedGarments.value) {
        await db.records.update(id, {
          'data.is_available': makeAvailableImmediately.value,
          updatedAt: now
        });
      }
      toast.success('Lessive enregistrée !');
    }

    showAddModal.value = false;
    editingLessiveId.value = null;
    selectedGarments.value = [];
    makeAvailableImmediately.value = false;
    emit('data-updated');
    loadData();
  } catch (err) {
    console.error(err);
  }
};

// Delete historical Laundry record
const handleDeleteLessive = async (id: string) => {
  try {
    await db.records.update(id, {
      deletedAt: Date.now(),
      updatedAt: Date.now()
    });
    emit('data-updated');
    loadData();
  } catch (err) {
    console.error(err);
  }
};
</script>

<template>
  <div class="lessives-view">
    <div class="view-header">
      <div>
        <h2>Lessives</h2>
        <p class="text-sub">Enregistre tes machines au moment d'étendre ton linge pour suivre son cycle de séchage et réinitialiser sa fraîcheur.</p>
      </div>
      <div class="view-actions">
        <button class="btn btn-neutral mobile-info-button" title="Comment ça marche ?" @click="showHowItWorks = true"><Info :size="18" /></button>
        <button @click="openAddModal" class="btn btn-primary">
          <Plus :size="18" /> Nouvelle lessive
        </button>
      </div>
    </div>

    <!-- Main Content Grid -->
    <div class="lessives-grid-layout">
      <!-- Historical List Card -->
      <div class="card glass history-card">
        <h3 class="font-bold flex-row mb-4"><Archive :size="18" /> Historique</h3>
        
        <div v-if="isLoading" class="text-center py-4">
          <div class="spinner"></div>
        </div>

        <div v-else-if="lessives.length === 0" class="empty-state text-center py-4 text-muted">
          <ShieldAlert :size="36" class="mx-auto mb-2 text-muted" />
          <p>Aucune lessive enregistrée pour le moment.</p>
        </div>

        <div v-else class="history-list">
          <div v-for="les in lessives" :key="les.id" class="history-item">
            <div class="history-header">
              <span class="history-date flex-row"><Calendar :size="14" /> {{ formatToFrenchDate(les.data.date) }}</span>
              <div class="flex-row gap-1">
                <button @click="duplicateLessive(les)" class="action-btn duplicate" title="Dupliquer"><Copy :size="14" /></button>
                <button @click="openEditLessive(les)" class="action-btn edit" title="Modifier">
                  <Edit2 :size="14" />
                </button>
                <button @click="handleDeleteLessive(les.id!)" class="action-btn delete" title="Supprimer">
                  <Trash2 :size="14" />
                </button>
              </div>
            </div>
            <div class="history-clothes text-sub mt-2">
              <div class="flex-row flex-wrap gap-1">
                <span 
                  v-for="gId in les.data.vetements_laves || []" 
                  :key="gId" 
                  class="badge badge-secondary"
                >
                  {{ clothes.find(c => c.id === gId)?.data.nom || 'Vêtement inconnu' }}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- Quick Explanation Card -->
      <div class="card glass info-card-side desktop-info-card">
        <h3 class="font-bold mb-2"><Clock :size="18" /> Comment ça marche ?</h3>
        <p class="text-sub text-sm leading-relaxed mb-4">
          1. Dès que tu mets un habit au linge sale, décoche sa disponibilité dans l'onglet <strong>Dressing</strong> (ou coche l'option lors de l'enregistrement de ta tenue).
        </p>
        <p class="text-sub text-sm leading-relaxed mb-4">
          2. Quand tu étends ta machine, clique sur <strong>Nouvelle lessive</strong> et sélectionne les vêtements lavés.
        </p>
        <p class="text-sub text-sm leading-relaxed mb-4">
          3. Sauf si tu coches "Disponible immédiatement", les habits resteront indisponibles le temps qu'ils sèchent (délai de séchage configurable dans les <strong>Préférences</strong>, par défaut 24 heures).
        </p>
        <p class="text-sub text-sm leading-relaxed">
          4. Une fois secs, l'application les remettra automatiquement disponibles, remettra à zéro leur nombre d'utilisations, et mettra à jour leur date de dernier lavage !
        </p>
      </div>
    </div>

    <div v-if="showHowItWorks" class="modal-overlay" @click.self="showHowItWorks = false">
      <section class="modal-container how-it-works-modal" role="dialog" aria-modal="true" aria-labelledby="laundry-help-title">
        <div class="modal-header">
          <h3 id="laundry-help-title" class="flex-row gap-2"><Clock :size="18" /> Comment ça marche ?</h3>
          <button class="modal-close" aria-label="Fermer" @click="showHowItWorks = false"><X :size="20" /></button>
        </div>
        <div class="modal-body">
          <p class="text-sub text-sm leading-relaxed mb-4">1. Dès que tu mets un habit au linge sale, décoche sa disponibilité dans l'onglet <strong>Dressing</strong> (ou coche l'option lors de l'enregistrement de ta tenue).</p>
          <p class="text-sub text-sm leading-relaxed mb-4">2. Quand tu étends ta machine, clique sur <strong>Nouvelle lessive</strong> et sélectionne les vêtements lavés.</p>
          <p class="text-sub text-sm leading-relaxed mb-4">3. Sauf si tu coches « Disponible immédiatement », les habits resteront indisponibles le temps qu'ils sèchent (délai configurable dans les <strong>Préférences</strong>, 24 heures par défaut).</p>
          <p class="text-sub text-sm leading-relaxed">4. Une fois secs, l'application les remet automatiquement disponibles, remet à zéro leur nombre d'utilisations et met à jour leur date de dernier lavage.</p>
        </div>
        <div class="modal-footer"><button class="btn btn-primary" @click="showHowItWorks = false">Compris</button></div>
      </section>
    </div>

    <!-- Add Laundry Event Modal -->
    <div v-if="showAddModal" class="modal-overlay">
      <div class="modal-container">
        <div class="modal-header">
          <h3>{{ editingLessiveId ? 'Modifier la lessive' : 'Enregistrer une lessive' }}</h3>
          <button @click="showAddModal = false" class="modal-close"><X :size="20" /></button>
        </div>
        <div class="modal-body">
          <div class="form-group">
            <label>Date de la lessive / lavage</label>
            <input v-model="dateSaisie" type="date" class="input" />
          </div>

          <div class="clothes-selector-box mt-4">
            <label class="font-bold text-xs text-sub mb-2 block">SÉLECTIONNE LES VÊTEMENTS LAVÉS *</label>
            
            <div class="selection-actions flex-row mb-2">
              <button @click="selectAllUnavailable" class="btn btn-sm text-xs btn-primary" :disabled="clothesSortedByLikelihood.unavailable.length === 0">
                Tout sélectionner au linge sale ({{ clothesSortedByLikelihood.unavailable.length }})
              </button>
              <button @click="deselectAll" class="btn btn-sm text-xs btn-secondary">
                Tout désélectionner
              </button>
            </div>

            <div class="laundry-clothes-list mt-2">
              <!-- Unavailable clothes (Highly likely to be washed) -->
              <div class="laundry-section" v-if="clothesSortedByLikelihood.unavailable.length > 0">
                <span class="section-label">Au linge sale (Indisponibles)</span>
                <div class="garment-checkbox-grid">
                  <div 
                    v-for="item in clothesSortedByLikelihood.unavailable" 
                    :key="item.id"
                    class="garment-check-item"
                    :class="{ 'checked': selectedGarments.includes(item.id!) }"
                    @click="toggleGarment(item.id!)"
                  >
                    <div class="check-box">
                      <Check v-if="selectedGarments.includes(item.id!)" :size="12" />
                    </div>
                    <span>{{ item.data.nom }} <span class="text-xs text-muted">({{ item.data.categorie }})</span></span>
                  </div>
                </div>
              </div>

              <!-- Available clothes (Can also be checked) -->
              <div class="laundry-section mt-4">
                <span class="section-label">Autres vêtements (Déjà marqués disponibles)</span>
                <div class="garment-checkbox-grid">
                  <div 
                    v-for="item in clothesSortedByLikelihood.available" 
                    :key="item.id"
                    class="garment-check-item"
                    :class="{ 'checked': selectedGarments.includes(item.id!) }"
                    @click="toggleGarment(item.id!)"
                  >
                    <div class="check-box">
                      <Check v-if="selectedGarments.includes(item.id!)" :size="12" />
                    </div>
                    <span>{{ item.data.nom }} <span class="text-xs text-muted">({{ item.data.categorie }})</span></span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <!-- Immediate Availability option -->
          <div class="form-group mt-4 border-top pt-4">
            <div class="flex-row">
              <label class="switch">
                <input type="checkbox" v-model="makeAvailableImmediately" />
                <span class="slider"></span>
              </label>
              <span class="text-sub font-bold text-sm">Disponibles immédiatement (déjà secs)</span>
            </div>
            <p class="text-xs text-muted mt-1 ml-10">(Si décoché, ils deviendront disponibles après le délai de séchage configuré)</p>
          </div>
        </div>
        <div class="modal-footer">
          <span class="badge badge-primary text-xs mr-auto" v-if="selectedGarments.length > 0">
            {{ selectedGarments.length }} vêtements sélectionnés
          </span>
          <button @click="showAddModal = false" class="btn btn-secondary">Annuler</button>
          <button @click="handleAddLessive" class="btn btn-primary" :disabled="selectedGarments.length === 0">
            Enregistrer
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped lang="scss">
.lessives-grid-layout {
  display: grid;
  grid-template-columns: 2fr 1fr;
  gap: 1.5rem;
  align-items: start;
  
  @media (max-width: 768px) {
    grid-template-columns: 1fr;
  }
}

.history-list {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.history-item {
  border: 1px solid var(--border-color);
  background-color: color-mix(in srgb, var(--color-white) 2%, transparent);
  border-radius: var(--radius-sm);
  padding: 1rem;
}

.history-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  border-bottom: 1px solid var(--border-color);
  padding-bottom: 0.5rem;
}

.history-date {
  font-weight: 700;
  font-size: 0.9rem;
}

.info-card-side {
  border-color: var(--color-border);
}

.mobile-info-button { display: none; }
@media (max-width: 768px) {
  .desktop-info-card { display: none; }
  .mobile-info-button { display: inline-flex; align-items: center; justify-content: center; padding: .65rem; }
  .how-it-works-modal { max-height: 85vh; overflow-y: auto; }
}

.block {
  display: block;
}

.laundry-clothes-list {
  max-height: 250px;
  overflow-y: auto;
  border: 1px solid var(--border-color);
  border-radius: var(--radius-sm);
  padding: 0.75rem;
  background-color: color-mix(in srgb, var(--color-black) 30%, transparent);
}

.laundry-section {
  .section-label {
    display: block;
    font-size: 0.75rem;
    font-weight: 800;
    color: var(--text-sub);
    text-transform: uppercase;
    letter-spacing: 0.025em;
    margin-bottom: 0.5rem;
  }
}

.garment-checkbox-grid {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
}

.garment-check-item {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  background-color: color-mix(in srgb, var(--color-white) 2%, transparent);
  border: 1px solid var(--border-color);
  border-radius: var(--radius-sm);
  padding: 0.4rem 0.6rem;
  font-size: 0.825rem;
  cursor: pointer;
  transition: var(--transition);
  
  &:hover {
    background-color: var(--border-hover);
    border-color: var(--border-hover);
  }
  
  &.checked {
    background-color: color-mix(in srgb, var(--color-primary) 12%, transparent);
    border-color: var(--color-primary);
    
    .check-box {
      background-color: var(--color-primary);
      border-color: var(--color-primary);
      color: var(--color-primary-contrast);
    }
  }
}

.check-box {
  width: 18px;
  height: 18px;
  border: 1px solid var(--border-color);
  border-radius: 4px;
  display: flex;
  align-items: center;
  justify-content: center;
  background-color: var(--bg-glass);
  flex-shrink: 0;
}

.border-top {
  border-top: 1px solid var(--border-color);
}

.pt-4 {
  padding-top: 1rem;
}

.ml-10 {
  margin-left: 3rem;
}

.mr-auto {
  margin-right: auto;
}

.spinner {
  width: 32px;
  height: 32px;
  border: 4px solid var(--border-color);
  border-top-color: var(--color-primary);
  border-radius: 50%;
  animation: spin 1s linear infinite;
  margin: 0 auto;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}
</style>
