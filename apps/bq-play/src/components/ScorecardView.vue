<script setup lang="ts">
import { ref, onMounted, computed, watch } from 'vue';
import { db, generateId, type RecordEntry } from '../db/index';
import { 
  PARTIES_COL_ID, 
  getLudothequeRecords 
} from '../db/queries';
import { Play, Trash2, ShieldAlert, Check, X, Award, RotateCcw, PenTool, History } from '@lucide/vue';
import { useToast } from '@bq/theme/useToast';

const emit = defineEmits(['data-updated']);
const toast = useToast();

const games = ref<RecordEntry[]>([]);
const isLoading = ref(true);

// State for New Game Setup
const selectedGameId = ref('');
const gameSearch = ref('');
const scoreLimit = ref<number | ''>('');
const scoreMode = ref<'points' | 'chrono'>('points');
const trackRounds = ref(true);
const limitOutcome = ref<'gagnant' | 'perdant'>('gagnant');
const participantKind = ref<'individuel' | 'équipe' | 'coop'>('individuel');
const teamCount = ref(2);
const teamAssignments = ref<Record<number, string[]>>({ 1: [], 2: [] });
const newPlayerName = ref('');
const players = ref<string[]>([]);
const selectedWinners = ref<string[]>([]);
const hasManuallyModifiedWinner = ref(false);
const filteredGames = computed(() => {
  const query = gameSearch.value.trim().toLocaleLowerCase('fr');
  return games.value.filter(g => !query || String(g.data.nom || '').toLocaleLowerCase('fr').includes(query));
});

// State for Active Game Session (Resilient in localStorage)
const isActiveGame = ref(false);
const activeGameDetails = ref({
  gameId: '',
  gameName: '',
  limit: null as number | null,
  players: [] as string[],
  manches: [] as Array<{ manche: number; scores: Record<string, number> }>,
  scoreMode: 'points' as 'points' | 'chrono', trackRounds: true, finalTime: '',
  participantKind: 'individuel' as 'individuel' | 'équipe' | 'coop', winners: [] as string[],
  finalScores: {} as Record<string, number>, roster: [] as string[], teams: [] as Array<{ name: string; players: string[] }>,
  limitOutcome: 'gagnant' as 'gagnant' | 'perdant'
});

// Next Round Input State
const currentRoundScores = ref<Record<string, number>>({});

const loadData = async () => {
  isLoading.value = true;
  try {
    games.value = await getLudothequeRecords();
    
    // Select first game as default in setup if any
    if (games.value.length > 0 && !selectedGameId.value) selectedGameId.value = games.value[0].id!;
  } catch (err) {
    console.error(err);
  } finally {
    isLoading.value = false;
  }
};

onMounted(() => {
  loadData();
  
  // Load active session from localStorage if exists
  const savedSession = localStorage.getItem('bq-play-active-session');
  if (savedSession) {
    try {
      activeGameDetails.value = JSON.parse(savedSession);
      if (activeGameDetails.value.winners && activeGameDetails.value.winners.length > 0) {
        selectedWinners.value = activeGameDetails.value.winners;
        hasManuallyModifiedWinner.value = true;
      }
      activeGameDetails.value.scoreMode ||= 'points';
      activeGameDetails.value.trackRounds ??= true;
      activeGameDetails.value.participantKind ||= 'individuel';
      isActiveGame.value = true;
      initializeRoundInput();
      activeGameDetails.value.finalScores ||= Object.fromEntries(activeGameDetails.value.players.map(p => [p, 0]));
      activeGameDetails.value.roster ||= [...activeGameDetails.value.players];
      activeGameDetails.value.teams ||= [];
      activeGameDetails.value.limitOutcome ||= 'gagnant';
      if (!hasManuallyModifiedWinner.value) {
        updateAutoWinner();
      }
    } catch (e) {
      console.error('Failed to parse saved session:', e);
    }
  }
});

// Initialize round input with 0 for all players
const initializeRoundInput = () => {
  const scores: Record<string, number> = {};
  activeGameDetails.value.players.forEach(p => {
    scores[p] = 0;
  });
  currentRoundScores.value = scores;
};

// Save session to localStorage on any change to make it fully resilient
watch(activeGameDetails, (newDetails) => {
  if (isActiveGame.value) {
    localStorage.setItem('bq-play-active-session', JSON.stringify(newDetails));
  }
}, { deep: true });

// Setup Player Add/Remove
const addPlayer = () => {
  const name = newPlayerName.value.trim();
  if (!name) return;
  if (players.value.includes(name)) {
    toast.warning('Ce joueur est déjà dans la partie.');
    return;
  }
  players.value.push(name);
  newPlayerName.value = '';
};

const removePlayer = (name: string) => {
  players.value = players.value.filter(p => p !== name);
  Object.keys(teamAssignments.value).forEach(key => {
    teamAssignments.value[Number(key)] = teamAssignments.value[Number(key)].filter(player => player !== name);
  });
};

const setTeamCount = (value: number) => {
  teamCount.value = Math.max(2, Math.min(8, Number(value) || 2));
  const next: Record<number, string[]> = {};
  for (let i = 1; i <= teamCount.value; i++) next[i] = teamAssignments.value[i] || [];
  teamAssignments.value = next;
};

const toggleTeamPlayer = (teamNumber: number, name: string) => {
  const current = teamAssignments.value[teamNumber] || [];
  teamAssignments.value[teamNumber] = current.includes(name)
    ? current.filter(player => player !== name)
    : [...current, name];
};

const configuredParticipants = computed(() => {
  if (participantKind.value === 'équipe') {
    return Array.from({ length: teamCount.value }, (_, index) => `Équipe ${index + 1}`);
  }
  if (participantKind.value === 'coop') return ['Tous les joueurs'];
  return [...players.value];
});

// Start Game!
const startGame = () => {
  if (!selectedGameId.value) {
    toast.warning('Veuillez sélectionner un jeu.');
    return;
  }
  if (players.value.length === 0) {
    toast.warning('Veuillez ajouter au moins un joueur.');
    return;
  }
  if (participantKind.value === 'équipe' && configuredParticipants.value.some(name => !teamAssignments.value[Number(name.replace('Équipe ', ''))]?.length)) {
    toast.warning('Ajoute au moins un joueur dans chaque équipe.');
    return;
  }

  const selectedGame = games.value.find(g => g.id === selectedGameId.value);
  const teams = participantKind.value === 'équipe'
    ? configuredParticipants.value.map(name => ({ name, players: [...teamAssignments.value[Number(name.replace('Équipe ', ''))]] }))
    : [];
  const participants = configuredParticipants.value;
  activeGameDetails.value = {
    gameId: selectedGameId.value,
    gameName: selectedGame ? selectedGame.data.nom : 'Jeu inconnu',
    limit: scoreMode.value === 'points' && scoreLimit.value ? Number(scoreLimit.value) : null,
    players: participants,
    manches: [], scoreMode: scoreMode.value, trackRounds: scoreMode.value === 'points' && trackRounds.value,
    finalTime: '', participantKind: participantKind.value, winners: [],
    finalScores: Object.fromEntries(participants.map(p => [p, 0])), roster: [...players.value], teams,
    limitOutcome: limitOutcome.value
  };
  selectedWinners.value = [];
  hasManuallyModifiedWinner.value = false;

  isActiveGame.value = true;
  localStorage.setItem('bq-play-active-session', JSON.stringify(activeGameDetails.value));
  initializeRoundInput();
};

// Calculate Cumulative Total Scores
const playerTotals = computed(() => {
  if (activeGameDetails.value.trackRounds === false) return activeGameDetails.value.finalScores;
  const totals: Record<string, number> = {};
  activeGameDetails.value.players.forEach(p => {
    totals[p] = 0;
  });

  activeGameDetails.value.manches.forEach(m => {
    activeGameDetails.value.players.forEach(p => {
      totals[p] += Number(m.scores[p]) || 0;
    });
  });

  return totals;
});

// Check if any player reached/exceeded the score limit
const overLimitAlerts = computed(() => {
  const limit = activeGameDetails.value.limit;
  if (!limit) return [];

  const alerts: string[] = [];
  activeGameDetails.value.players.forEach(p => {
    const total = playerTotals.value[p] || 0;
    if (total >= limit) {
      alerts.push(activeGameDetails.value.limitOutcome === 'perdant'
        ? `${p} a perdu : limite de ${limit} points atteinte (${total} pts).`
        : `${p} a gagné : limite de ${limit} points atteinte (${total} pts).`);
    }
  });

  return alerts;
});

// Add Round scores
const addRound = () => {
  const scoresCopy: Record<string, number> = {};
  activeGameDetails.value.players.forEach(p => {
    scoresCopy[p] = Number(currentRoundScores.value[p]) || 0;
  });

  const nextMancheNum = activeGameDetails.value.manches.length + 1;
  activeGameDetails.value.manches.push({
    manche: nextMancheNum,
    scores: scoresCopy
  });

  // Reset input form
  initializeRoundInput();
};

// Delete Last Round (correction)
const deleteLastRound = () => {
  if (activeGameDetails.value.manches.length === 0) return;
  activeGameDetails.value.manches.pop();
};

// End & Save Game session
const endAndSaveGame = async () => {
  try {
    const winners = [...selectedWinners.value];
    const newRecord: RecordEntry = {
      id: `rec-${generateId()}`,
      collectionId: PARTIES_COL_ID,
      data: {
        date: new Date().toISOString().split('T')[0],
        jeu: activeGameDetails.value.gameName, // we store the name as a string or ID, storing gameName is standard in bq-metrics
        participants: [...activeGameDetails.value.roster],
        entites_score: [...activeGameDetails.value.players],
        equipes: JSON.stringify(activeGameDetails.value.teams),
        score_limite: activeGameDetails.value.limit,
        vainqueur: winners.length ? winners.join(', ') : 'Personne',
        vainqueurs: JSON.stringify(winners),
        type_score: activeGameDetails.value.scoreMode || 'points',
        chrono_final: activeGameDetails.value.finalTime || null,
        avec_manches: activeGameDetails.value.trackRounds !== false,
        type_participant: activeGameDetails.value.participantKind || 'individuel',
        issue_limite: activeGameDetails.value.limitOutcome || 'gagnant',
        scores_finaux: JSON.stringify(activeGameDetails.value.scoreMode === 'chrono' ? {} : playerTotals.value),
        manches_historique: JSON.stringify(activeGameDetails.value.manches)
      },
      createdAt: Date.now(),
      updatedAt: Date.now()
    };

    await db.records.add(newRecord);

    // Clear active session
    isActiveGame.value = false;
    localStorage.removeItem('bq-play-active-session');
    
    emit('data-updated');
    toast.success('La partie a été enregistrée avec succès !');
  } catch (err) {
    console.error(err);
  }
};

// Automatically compute suggested winner(s) based on pre-established rules & conditions
const computeSuggestedWinners = (): string[] => {
  const pList = activeGameDetails.value.players;
  if (!pList || pList.length === 0) return [];

  // Coop mode: all players win
  if (activeGameDetails.value.participantKind === 'coop') {
    return ['Tous les joueurs'];
  }

  // Chrono mode: not score-based
  if (activeGameDetails.value.scoreMode === 'chrono') {
    return [];
  }

  // Points mode: check if any score has been entered
  const hasScores = activeGameDetails.value.trackRounds === false
    ? Object.values(activeGameDetails.value.finalScores || {}).some(s => s !== 0)
    : activeGameDetails.value.manches.length > 0;

  if (!hasScores) return [];

  const totals = playerTotals.value;
  const limit = activeGameDetails.value.limit;
  const outcome = activeGameDetails.value.limitOutcome;

  // Rule 1: Limit reached with outcome "perdant" (loser reached threshold, lowest score wins, e.g. Skyjo / 6 qui prend / Uno)
  if (limit && outcome === 'perdant') {
    const overLimit = pList.filter(p => (totals[p] || 0) >= limit);
    if (overLimit.length > 0) {
      const underLimit = pList.filter(p => (totals[p] || 0) < limit);
      const candidates = underLimit.length > 0 ? underLimit : pList;
      const minScore = Math.min(...candidates.map(p => totals[p] || 0));
      return candidates.filter(p => (totals[p] || 0) === minScore);
    } else {
      const minScore = Math.min(...pList.map(p => totals[p] || 0));
      return pList.filter(p => (totals[p] || 0) === minScore);
    }
  }

  // Rule 2: Limit reached with outcome "gagnant" (target points race, e.g. 1000 Bornes, Catan)
  if (limit && outcome === 'gagnant') {
    const overLimit = pList.filter(p => (totals[p] || 0) >= limit);
    if (overLimit.length > 0) {
      const maxScore = Math.max(...overLimit.map(p => totals[p] || 0));
      return overLimit.filter(p => (totals[p] || 0) === maxScore);
    } else {
      const maxScore = Math.max(...pList.map(p => totals[p] || 0));
      return pList.filter(p => (totals[p] || 0) === maxScore);
    }
  }

  // Rule 3: Standard game without limit -> highest score wins
  const maxScore = Math.max(...pList.map(p => totals[p] || 0));
  return pList.filter(p => (totals[p] || 0) === maxScore);
};

const updateAutoWinner = () => {
  if (!hasManuallyModifiedWinner.value) {
    const suggested = computeSuggestedWinners();
    selectedWinners.value = suggested;
    activeGameDetails.value.winners = [...suggested];
  }
};

const resetAutoWinner = () => {
  hasManuallyModifiedWinner.value = false;
  updateAutoWinner();
};

watch(playerTotals, () => {
  updateAutoWinner();
}, { deep: true });

const toggleWinner = (name: string) => {
  hasManuallyModifiedWinner.value = true;
  selectedWinners.value = selectedWinners.value.includes(name)
    ? selectedWinners.value.filter(w => w !== name)
    : [...selectedWinners.value, name];
  activeGameDetails.value.winners = [...selectedWinners.value];
};

// Cancel active game
const cancelGame = () => {
  isActiveGame.value = false;
  localStorage.removeItem('bq-play-active-session');
};
</script>

<template>
  <div class="scorecard-view">
    <div class="view-header">
      <div>
        <h2>Tableau des scores</h2>
        <p class="text-sub">Configure une partie avec joueurs ou équipes, scores par manche ou chrono final, puis enregistre le résultat.</p>
      </div>
    </div>

    <!-- Loading -->
    <div v-if="isLoading" class="text-center py-4">
      <div class="mini-spinner"></div>
    </div>

    <!-- SCREEN 1: Game setup form (not active game) -->
    <div v-else-if="!isActiveGame" class="setup-game-screen card glass max-width-600">
      <h3 class="font-bold flex-row mb-4"><Play :size="18" /> Lancer une partie</h3>
      
      <div class="form-group">
        <label>Sélectionner le jeu *</label>
        <input v-model="gameSearch" type="search" placeholder="Rechercher un jeu..." class="input mb-2" />
        <select v-model="selectedGameId" class="select font-bold text-primary">
          <option v-if="games.length === 0" value="">Aucun jeu disponible</option>
          <option v-if="filteredGames.length === 0 && games.length" value="">Aucun résultat</option>
          <option v-for="g in filteredGames" :key="g.id" :value="g.id">{{ g.data.nom }} ({{ g.data.type_jeu }})</option>
        </select>
        <p class="text-xs text-muted mt-1" v-if="games.length === 0">Pense à ajouter un jeu dans l'onglet <strong>Ludothèque</strong> avant de jouer.</p>
      </div>

      <div class="form-group">
        <label>Mode de suivi *</label>
        <select v-model="scoreMode" class="select"><option value="points">Points</option><option value="chrono">Chrono final</option></select>
      </div>
      <div v-if="scoreMode === 'points'" class="form-group">
        <label>Score limite à atteindre</label>
        <div class="limit-config-row">
          <input v-model="scoreLimit" type="number" placeholder="Optionnel · ex. 100" class="input" />
          <select v-model="limitOutcome" class="select" aria-label="Résultat quand la limite est atteinte">
            <option value="gagnant">Limite atteinte : gagnant</option>
            <option value="perdant">Limite atteinte : perdant</option>
          </select>
        </div>
        <p class="text-xs text-muted mt-1">Choisis si atteindre cette limite fait gagner ou perdre le joueur/l’équipe.</p>
      </div>
      <label v-if="scoreMode === 'points'" class="round-toggle"><input v-model="trackRounds" type="checkbox" /> <span>Saisir les scores manche par manche</span></label>
      <div class="form-group"><label>Format de participation</label><select v-model="participantKind" class="select"><option value="individuel">Individuel</option><option value="équipe">Équipe</option><option value="coop">Coop</option></select></div>

      <!-- Add Participants -->
      <div class="form-group mt-4">
        <label>Joueurs *</label>
        <div class="player-input-row flex-row mt-1 mb-3">
          <input 
            v-model="newPlayerName" 
            type="text" 
            placeholder="Nom du joueur..."
            class="input" 
            @keyup.enter="addPlayer" 
          />
          <button @click="addPlayer" class="btn btn-primary">Ajouter</button>
        </div>

        <div class="players-chips-list">
          <span 
            v-for="p in players" 
            :key="p" 
            class="player-chip badge badge-primary"
          >
            {{ p }}
            <button @click="removePlayer(p)" class="remove-chip-btn"><X :size="10" /></button>
          </span>
          <span v-if="players.length === 0" class="text-xs text-muted italic">Aucun participant ajouté.</span>
        </div>
      </div>

      <div v-if="participantKind === 'équipe'" class="form-group team-setup">
        <label for="team-count">Nombre d’équipes</label>
        <input id="team-count" :value="teamCount" @change="setTeamCount(($event.target as HTMLInputElement).valueAsNumber)" type="number" min="2" max="8" class="input team-count-input" />
        <div v-for="teamNumber in teamCount" :key="teamNumber" class="team-assignment">
          <strong>Équipe {{ teamNumber }}</strong>
          <label v-for="player in players" :key="player" class="team-player-option">
            <input type="checkbox" :checked="teamAssignments[teamNumber]?.includes(player) || false" @change="toggleTeamPlayer(teamNumber, player)" />
            <span>{{ player }}</span>
          </label>
          <span v-if="players.length === 0" class="text-xs text-muted">Ajoute d’abord les joueurs à la partie.</span>
        </div>
      </div>

      <button @click="startGame" class="btn btn-primary w-100 mt-4" :disabled="players.length === 0 || games.length === 0">
        Démarrer la partie ! <Play :size="14" />
      </button>
    </div>

    <!-- SCREEN 2: Active Ledger Scorecard -->
    <div v-else class="active-scorecard-screen">
      <!-- Alerts Banner if score reached -->
      <div class="alerts-banner mb-4" v-if="overLimitAlerts.length > 0">
        <div v-for="alt in overLimitAlerts" :key="alt" class="card glass overdue-card flex-row gap-3">
          <ShieldAlert class="text-danger flex-shrink-0" :size="20" />
          <span class="font-bold text-sm text-danger">{{ alt }}</span>
        </div>
      </div>

      <div class="scorecard-active-grid">
        <!-- Totals Ledger Board -->
        <div class="card glass totals-card">
          <div class="flex-row justify-between mb-4">
            <h3 class="font-bold text-md flex-row"><Award :size="18" class="text-primary" /> Tableau des Scores : {{ activeGameDetails.gameName }}</h3>
            <span class="badge badge-warning text-xs font-bold" v-if="activeGameDetails.limit">Limite : {{ activeGameDetails.limit }} pts</span>
            <span class="badge badge-warning text-xs font-bold" v-if="activeGameDetails.scoreMode === 'chrono'">Chrono : {{ activeGameDetails.finalTime || 'à renseigner' }}</span>
          </div>

          <!-- Players totals grid -->
          <div v-if="activeGameDetails.scoreMode !== 'chrono'" class="players-totals-grid">
            <div 
              v-for="p in activeGameDetails.players" 
              :key="p" 
              class="player-total-box"
              :class="{ 'leader': playerTotals[p] === Math.max(...Object.values(playerTotals)) && activeGameDetails.manches.length > 0 }"
            >
              <span class="p-name font-bold block text-sm">{{ p }}</span>
              <span class="p-score font-black text-2xl block mt-1">{{ playerTotals[p] }} pts</span>
            </div>
          </div>
        </div>

        <!-- Saisie points for Next Round -->
        <div v-if="activeGameDetails.scoreMode !== 'chrono' && activeGameDetails.trackRounds !== false" class="card glass new-round-card">
          <h3 class="font-bold text-sm flex-row mb-3"><PenTool :size="14" /> Saisie Manche {{ activeGameDetails.manches.length + 1 }}</h3>
          
          <div class="round-scores-inputs mt-2">
            <div 
              v-for="p in activeGameDetails.players" 
              :key="p" 
              class="round-input-group flex-row justify-between mb-2"
            >
              <span class="font-bold text-sub text-sm">{{ p }} :</span>
              <input 
                v-model="currentRoundScores[p]" 
                type="number" 
                class="input round-num-input" 
              />
            </div>
          </div>

          <div class="flex-row gap-2 mt-4">
            <button @click="addRound" class="btn btn-primary flex-grow">
              Valider la manche
            </button>
            <button 
              @click="deleteLastRound" 
              class="btn btn-secondary btn-icon" 
              title="Annuler la dernière manche"
              :disabled="activeGameDetails.manches.length === 0"
            >
              <RotateCcw :size="14" />
            </button>
          </div>
        </div>
      </div>

      <!-- History of rounds list -->
      <div v-if="activeGameDetails.scoreMode !== 'chrono' && activeGameDetails.trackRounds !== false" class="card glass rounds-ledger-card mt-4">
        <h3 class="font-bold text-sm mb-3 flex-row align-center gap-1"><History :size="14" /> Historique des Manches</h3>
        
        <div v-if="activeGameDetails.manches.length === 0" class="text-center py-3 text-muted text-xs">
          <p>Aucune manche jouée pour le moment. Renseigne les scores ci-dessus.</p>
        </div>

        <div v-else class="manches-table text-sm">
          <div class="table-header-row flex-row font-bold text-muted uppercase text-xs mb-2">
            <span class="th-num">Manche</span>
            <span v-for="p in activeGameDetails.players" :key="p" class="th-score">{{ p }}</span>
          </div>

          <div 
            v-for="m in activeGameDetails.manches" 
            :key="m.manche" 
            class="table-data-row flex-row mb-2 pb-2"
          >
            <span class="td-num font-bold">#{{ m.manche }}</span>
            <span v-for="p in activeGameDetails.players" :key="p" class="td-score">
              {{ m.scores[p] }} pts
            </span>
          </div>
        </div>
      </div>

      <div v-if="activeGameDetails.scoreMode === 'chrono'" class="card glass mt-4">
        <label class="font-bold text-sm">Chrono final</label>
        <input v-model="activeGameDetails.finalTime" type="text" class="input mt-1" placeholder="Ex : 12 min 34 s" />
      </div>

      <div v-if="activeGameDetails.scoreMode === 'points' && activeGameDetails.trackRounds === false" class="card glass mt-4">
        <h3 class="font-bold text-sm mb-3">Scores finaux</h3>
        <div v-for="p in activeGameDetails.players" :key="p" class="round-input-group flex-row justify-between mb-2">
          <span class="font-bold text-sub text-sm">{{ p }} :</span>
          <input v-model.number="activeGameDetails.finalScores[p]" type="number" class="input round-num-input" />
        </div>
      </div>

      <div class="card glass mt-4">
        <div class="flex-row justify-between align-center mb-2">
          <h3 class="font-bold text-sm">Résultat</h3>
          <button 
            v-if="hasManuallyModifiedWinner" 
            @click="resetAutoWinner" 
            class="btn btn-neutral btn-xs"
            title="Rétablir la pré-sélection automatique selon les scores"
          >
            Auto-sélectionner
          </button>
        </div>
        <p class="text-xs text-muted mb-2">Le vainqueur est pré-sélectionné selon les règles du jeu. Tu peux ajuster la sélection en cliquant sur les joueurs si besoin.</p>
        <div class="players-chips-list">
          <button v-for="p in activeGameDetails.players" :key="p" class="btn" :class="selectedWinners.includes(p) ? 'btn-primary' : 'btn-secondary'" @click="toggleWinner(p)">{{ selectedWinners.includes(p) ? '✓ ' : '' }}{{ p }}</button>
        </div>
      </div>

      <!-- Footer action controls -->
      <div class="active-footer-actions flex-row mt-4">
        <button @click="endAndSaveGame" class="btn btn-secondary flex-grow font-black uppercase text-sm flex-row justify-center">
          <Check :size="16" /> Finir & Enregistrer la Partie
        </button>
        <button @click="cancelGame" class="btn btn-danger btn-sm">
          <Trash2 :size="16" /> Annuler
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped lang="scss">
.max-width-600 {
  max-width: 600px;
  margin: 0 auto;
}

.player-input-row {
  display: flex;
  gap: 0.5rem;
}

.limit-config-row {
  display: grid;
  grid-template-columns: minmax(100px, 0.8fr) minmax(190px, 1.2fr);
  gap: 0.5rem;
  margin-top: 0.35rem;

  @media (max-width: 520px) {
    grid-template-columns: 1fr;
  }
}

.round-toggle {
  display: inline-flex;
  width: fit-content;
  max-width: 100%;
  align-items: center;
  justify-content: flex-start;
  gap: 0.55rem;
  margin: 0.75rem 0 1rem;
  cursor: pointer;

  input { flex: 0 0 auto; margin: 0; }
}

.team-setup { margin-top: 1rem; }
.team-count-input { max-width: 120px; margin-top: 0.35rem; }
.team-assignment {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem 1rem;
  padding: 0.75rem;
  margin-top: 0.6rem;
  border: 1px solid var(--border-color);
  border-radius: var(--radius-sm);
}
.team-assignment > strong { flex-basis: 100%; }
.team-player-option { display: inline-flex; align-items: center; gap: 0.4rem; cursor: pointer; }
.team-player-option input { margin: 0; }

.players-chips-list {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.player-chip {
  padding: 0.35rem 0.65rem;
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  
  .remove-chip-btn {
    background: none;
    border: none;
    color: color-mix(in srgb, var(--color-white) 70%, transparent);
    cursor: pointer;
    display: flex;
    align-items: center;
    
    &:hover {
      color: #ffffff;
    }
  }
}

.w-100 {
  width: 100%;
}

.overdue-card {
  border-color: color-mix(in srgb, var(--color-danger) 25%, transparent) !important;
  background-color: color-mix(in srgb, var(--color-danger) 2%, transparent) !important;
  padding: 0.75rem 1rem !important;
}

.scorecard-active-grid {
  display: grid;
  grid-template-columns: 2fr 1fr;
  gap: 1.5rem;
  align-items: start;
  
  @media (max-width: 768px) {
    grid-template-columns: 1fr;
  }
}

.players-totals-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(130px, 1fr));
  gap: 0.75rem;
}

.player-total-box {
  background-color: color-mix(in srgb, var(--color-white) 1%, transparent);
  border: 1px solid var(--border-color);
  padding: 0.75rem;
  border-radius: var(--radius-sm);
  text-align: center;
  
  &.leader {
    border-color: color-mix(in srgb, var(--color-primary) 30%, transparent);
    background-color: color-mix(in srgb, var(--color-primary) 5%, transparent);
    
    .p-name { color: var(--color-primary); }
  }
}

.round-num-input {
  width: 80px;
  text-align: center;
  padding: 0.35rem;
  font-weight: 700;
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

.active-footer-actions {
  gap: 0.75rem;
}

.flex-grow {
  flex-grow: 1;
}

.btn-icon {
  padding: 0.5rem;
}

.text-success { color: var(--color-success) !important; }
.text-danger { color: var(--color-danger) !important; }

.text-xs { font-size: 0.75rem; }
.text-sm { font-size: 0.85rem; }
.text-lg { font-size: 1.15rem; }
.text-2xl { font-size: 1.5rem; }
.font-bold { font-weight: 700; }
.font-black { font-weight: 900; }
.block { display: block; }
.mt-1 { margin-top: 0.25rem; }
.mt-3 { margin-top: 0.75rem; }
.mb-2 { margin-bottom: 0.5rem; }
.mb-3 { margin-bottom: 0.75rem; }
.mb-4 { margin-bottom: 1rem; }

.mini-spinner {
  width: 24px;
  height: 24px;
  border: 2px solid var(--border-color);
  border-top-color: var(--color-primary);
  border-radius: 50%;
  animation: spin 1s linear infinite;
  margin: 1rem auto;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}
</style>
