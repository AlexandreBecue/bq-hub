<script setup lang="ts">
import { ref, onMounted, computed } from 'vue';
import { db, type RecordEntry } from '../db/index';
import { 
  getPartiesRecords, 
  formatToFrenchDate 
} from '../db/queries';
import { Award, ShieldAlert, ChevronDown, ChevronUp, Trash2, Crown, Edit2, X, Copy } from '@lucide/vue';
import { duplicateRecord } from '@bq/theme/duplicateRecord';
import { useToast } from '@bq/theme/useToast';

const toast = useToast();

const parties = ref<RecordEntry[]>([]);
const isLoading = ref(true);

// State for unfolded session details (ID -> boolean)
const unfoldedSessions = ref<Record<string, boolean>>({});

// Edit Modal State
const isEditModalOpen = ref(false);
const editingParty = ref<RecordEntry | null>(null);
const editFormDate = ref('');
const editFormWinner = ref('');
const editFormChrono = ref('');
const editFormScores = ref<Record<string, number>>({});

const editPartyEntities = computed(() => {
  if (!editingParty.value) return [];
  const ent = editingParty.value.data.entites_score;
  if (Array.isArray(ent) && ent.length > 0) return ent;
  const part = editingParty.value.data.participants;
  if (Array.isArray(part) && part.length > 0) return part;
  if (typeof part === 'string' && part) return part.split(',').map(s => s.trim()).filter(Boolean);
  return Object.keys(editFormScores.value);
});

const openEditParty = (p: RecordEntry) => {
  editingParty.value = p;
  editFormDate.value = p.data.date || new Date().toISOString().split('T')[0];
  editFormWinner.value = p.data.vainqueur || '';
  editFormChrono.value = p.data.chrono_final || '';
  editFormScores.value = { ...parseJson(p.data.scores_finaux, {}) };
  isEditModalOpen.value = true;
};

const handleSavePartyEdit = async () => {
  if (!editingParty.value?.id) return;
  try {
    const rawData = JSON.parse(JSON.stringify(editingParty.value.data));
    rawData.date = editFormDate.value;
    rawData.vainqueur = editFormWinner.value || 'Personne';
    if (rawData.type_score === 'chrono') {
      rawData.chrono_final = editFormChrono.value;
    } else {
      rawData.scores_finaux = JSON.stringify(editFormScores.value);
    }
    await db.records.update(editingParty.value.id, {
      data: rawData,
      updatedAt: Date.now()
    });
    toast.success('Partie modifiée avec succès.');
    isEditModalOpen.value = false;
    editingParty.value = null;
    await loadData();
  } catch (err) {
    console.error('Erreur lors de la modification de la partie:', err);
    toast.error('Erreur lors de la modification de la partie.');
  }
};

const loadData = async () => {
  isLoading.value = true;
  try {
    parties.value = await getPartiesRecords();
  } catch (err) {
    console.error(err);
  } finally {
    isLoading.value = false;
  }
};

onMounted(() => {
  loadData();
});

const toggleUnfold = (id: string) => {
  unfoldedSessions.value[id] = !unfoldedSessions.value[id];
};

const parseJson = (str: any, fallback: any = {}) => {
  if (!str) return fallback;
  if (typeof str === 'object') return str;
  try {
    return JSON.parse(str || '{}');
  } catch (e) {
    return fallback;
  }
};

const handleDeleteParty = async (id: string) => {
  try {
    await db.records.update(id, {
      deletedAt: Date.now(),
      updatedAt: Date.now()
    });
    loadData();
  } catch (err) {
    console.error(err);
  }
};

const handleDuplicateParty = async (party: RecordEntry) => {
  await duplicateRecord(db, party);
  await loadData();
};
</script>

<template>
  <div class="historique-view">
    <div class="view-header">
      <div>
        <h2>Historique des parties</h2>
        <p class="text-sub">Passe en revue tes anciennes sessions de jeu, consulte les scores finaux et déplie les manches détaillées de chaque partie.</p>
      </div>
    </div>

    <!-- History list Display -->
    <div class="historique-container">
      <div v-if="isLoading" class="text-center py-4">
        <div class="spinner"></div>
      </div>

      <div v-else-if="parties.length === 0" class="card glass text-center py-4 text-muted text-sm">
        <ShieldAlert class="mx-auto mb-2 text-muted" :size="36" />
        <p>Aucune partie enregistrée dans l'historique.</p>
      </div>

      <div v-else class="parties-timeline-list">
        <div 
          v-for="p in parties" 
          :key="p.id" 
          class="card glass hoverable party-timeline-item"
          :class="{ 'expanded-item': unfoldedSessions[p.id!] }"
        >
          <div class="party-item-header flex-row justify-between flex-wrap gap-2">
            <div class="flex-row gap-3">
              <span class="winner-crown-wrapper flex-row">
                <Crown :size="16" class="text-warning" />
              </span>
              <div>
                <h4 class="party-game-name font-black text-sm">{{ p.data.jeu }}</h4>
                <p class="party-date text-xs text-sub mt-0.5">Le {{ formatToFrenchDate(p.data.date) }}</p>
              </div>
            </div>

            <div class="header-actions flex-row gap-2">
              <span class="badge badge-success flex-row text-xs font-bold">
                <Award :size="12" /> {{ p.data.vainqueur || 'Personne' }}
              </span>
              
              <button @click="openEditParty(p)" class="action-btn edit" title="Modifier la partie">
                <Edit2 :size="14" />
              </button>
              <button @click="handleDuplicateParty(p)" class="action-btn duplicate" title="Dupliquer la partie"><Copy :size="14" /></button>
              <button @click="handleDeleteParty(p.id!)" class="action-btn delete" title="Supprimer la partie">
                <Trash2 :size="14" />
              </button>
              <button @click="toggleUnfold(p.id!)" class="action-btn" :title="unfoldedSessions[p.id!] ? 'Replier' : 'Déplier'">
                <ChevronUp v-if="unfoldedSessions[p.id!]" :size="16" />
                <ChevronDown v-else :size="16" />
              </button>
            </div>
          </div>

          <div class="party-participants mt-3 flex-row gap-2 flex-wrap">
            <span class="text-xs text-muted font-bold uppercase">Joueurs :</span>
            <span v-for="player in (p.data.participants || [])" :key="player" class="badge badge-neutral">{{ player }}</span>
          </div>
          <div v-if="parseJson(p.data.equipes, []).length" class="party-teams mt-2 flex-row gap-2 flex-wrap">
            <span class="text-xs text-muted font-bold uppercase">Équipes :</span>
            <span v-for="team in parseJson(p.data.equipes, [])" :key="team.name" class="badge badge-neutral">
              <span v-if="team.players?.length">{{ team.players.join(', ') }}</span>
            </span>
          </div>

          <!-- Quick recap of final scores always visible -->
          <div v-if="p.data.type_score === 'chrono'" class="party-final-scores-bar mt-3 flex-row gap-2 flex-wrap">
            <span class="text-xs text-muted font-bold mr-1 uppercase">Chrono final :</span>
            <span class="badge badge-neutral"><strong>{{ p.data.chrono_final || 'Non renseigné' }}</strong></span>
          </div>
          <div class="party-final-scores-bar mt-3 flex-row gap-2 flex-wrap" v-if="p.data.type_score !== 'chrono' && !unfoldedSessions[p.id!]">
            <span class="text-xs text-muted font-bold mr-1 uppercase">Scores finaux :</span>
            <span 
              v-for="(score, player) in parseJson(p.data.scores_finaux)" 
              :key="player"
              class="badge"
              :class="player === p.data.vainqueur ? 'badge-primary' : 'badge-neutral'"
            >
              {{ player }} : <strong class="ml-1">{{ score }}</strong>
            </span>
          </div>

          <!-- Unfolded ledger of rounds (MANCHES DETAILS) -->
          <div class="unfolded-ledger-drawer mt-4 border-top pt-3" v-if="unfoldedSessions[p.id!] && p.data.type_score !== 'chrono' && parseJson(p.data.manches_historique, []).length">
            <h5 class="font-bold text-xs uppercase text-sub mb-3 flex-row justify-between">
              <span>Détail manches par manches</span>
            </h5>
            
            <div class="manches-ledger-table text-sm">
              <div class="table-header-row flex-row font-bold text-muted uppercase text-xs mb-2">
                <span class="th-num">Manche</span>
                <span v-for="plyr in (p.data.entites_score || p.data.participants)" :key="plyr" class="th-score" :class="{ 'text-primary-winner': plyr === p.data.vainqueur }">{{ plyr }}</span>
              </div>

              <div 
                v-for="m in parseJson(p.data.manches_historique, [])" 
                :key="m.manche" 
                class="table-data-row flex-row mb-2 pb-2"
              >
                <span class="td-num font-bold">#{{ m.manche }}</span>
                <span v-for="plyr in (p.data.entites_score || p.data.participants)" :key="plyr" class="td-score" :class="{ 'font-bold': plyr === p.data.vainqueur }">
                  {{ m.scores[plyr] }} pts
                </span>
              </div>

              <!-- Final Total row in table -->
              <div class="table-data-row flex-row mb-2 pb-2 border-top pt-2 font-bold bg-row-total">
                <span class="td-num uppercase font-black text-xs text-muted">TOTAL :</span>
                <span v-for="plyr in (p.data.entites_score || p.data.participants)" :key="plyr" class="td-score font-black" :class="{ 'text-primary-winner text-lg font-black': plyr === p.data.vainqueur }">
                  {{ parseJson(p.data.scores_finaux)[plyr] }} pts
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- Modal Modification de Partie -->
    <div v-if="isEditModalOpen && editingParty" class="modal-overlay">
      <div class="modal-container">
        <div class="modal-header">
          <h3 class="flex-row gap-2"><Edit2 :size="18" /> Modifier la partie ({{ editingParty.data.jeu }})</h3>
          <button @click="isEditModalOpen = false" class="modal-close"><X :size="20" /></button>
        </div>
        <div class="modal-body">
          <div class="form-group mb-3">
            <label>Date de la partie *</label>
            <input v-model="editFormDate" type="date" class="input" />
          </div>
          <div class="form-group mb-3">
            <label>Vainqueur de la partie *</label>
            <select v-model="editFormWinner" class="select">
              <option value="Personne">Personne</option>
              <option v-for="plyr in editPartyEntities" :key="plyr" :value="plyr">{{ plyr }}</option>
              <option v-if="editFormWinner && editFormWinner !== 'Personne' && !editPartyEntities.includes(editFormWinner)" :value="editFormWinner">{{ editFormWinner }}</option>
            </select>
          </div>
          <div v-if="editingParty.data.type_score === 'chrono'" class="form-group">
            <label>Chrono final</label>
            <input v-model="editFormChrono" type="text" class="input" placeholder="Ex : 12 min 34 s" />
          </div>
          <div v-else class="form-group">
            <label class="mb-2 block font-bold text-xs uppercase text-sub">Scores finaux</label>
            <div class="grid grid-2 gap-2">
              <div v-for="plyr in editPartyEntities" :key="plyr" class="form-group">
                <label class="text-xs">{{ plyr }}</label>
                <input v-model.number="editFormScores[plyr]" type="number" class="input" />
              </div>
            </div>
          </div>
        </div>
        <div class="modal-footer flex-row justify-end gap-2 border-top pt-3 mt-4">
          <button @click="isEditModalOpen = false" class="btn btn-neutral">Annuler</button>
          <button @click="handleSavePartyEdit" class="btn btn-primary">Enregistrer les modifications</button>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped lang="scss">
.parties-timeline-list {
  display: flex;
  flex-direction: column;
  gap: 1rem;
  max-width: 800px;
  margin: 0 auto;
}

.winner-crown-wrapper {
  width: 32px;
  height: 32px;
  border-radius: 50%;
  background-color: color-mix(in srgb, var(--color-warning) 10%, transparent);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 1.15rem;
  box-shadow: 0 0 10px color-mix(in srgb, var(--color-warning) 15%, transparent);
}

.delete-btn-link {
  background: none;
  border: none;
  cursor: pointer;
  font-weight: 700;
  
  &:hover {
    text-decoration: underline;
  }
}

.text-danger-icon {
  color: var(--color-danger);
}

.table-header-row, .table-data-row {
  display: grid;
  grid-template-columns: 80px repeat(auto-fill, minmax(80px, 1fr));
  gap: 0.5rem;
  align-items: center;
}

.table-data-row {
  border-bottom: 1px solid var(--border-color);
}

.th-score, .td-score {
  text-align: center;
}

.text-primary-winner {
  color: var(--color-primary) !important;
}

.bg-row-total {
  background-color: color-mix(in srgb, var(--color-white) 1%, transparent);
  border-bottom: none !important;
}

.border-top {
  border-top: 1px solid var(--border-color);
}

.pt-2 { padding-top: 0.5rem; }
.pt-3 { padding-top: 0.75rem; }
.mr-1 { margin-right: 0.25rem; }
.mt-3 { margin-top: 0.75rem; }
.mt-4 { margin-top: 1rem; }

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
