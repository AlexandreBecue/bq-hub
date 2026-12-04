<script setup lang="ts">
import { ref, onMounted } from 'vue';
import { db } from '../db/index';
import { syncEngine } from '../db/google-drive';
import { generateDemoData } from '../db/queries';
import { 
  getGeminiApiKey, 
  setGeminiApiKey, 
  getGeminiModel, 
  setGeminiModel, 
  listAvailableGeminiModels 
} from '../services/gemini';
import BaseSettings from '@bq/theme/BaseSettings.vue';
import { Sparkles, RefreshCw } from '@lucide/vue';
import { useToast } from '@bq/theme/useToast';

const emit = defineEmits(['data-updated']);
const toast = useToast();

const isDbEmpty = ref(true);
const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID;

// Gemini AI State
const geminiApiKey = ref(getGeminiApiKey());
const geminiModel = ref(getGeminiModel());
const availableModels = ref<Array<{ id: string; label: string }>>([
  { id: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash (Recommandé)' },
  { id: 'gemini-1.5-flash', label: 'Gemini 1.5 Flash' },
  { id: 'gemini-1.5-pro', label: 'Gemini 1.5 Pro' }
]);
const isFetchingModels = ref(false);

const checkDbStatus = async () => {
  const count = await db.records.count();
  isDbEmpty.value = count === 0;
};

onMounted(async () => {
  await checkDbStatus();
  if (geminiApiKey.value) {
    refreshModels();
  }
});

const refreshModels = async () => {
  if (!geminiApiKey.value.trim()) return;
  isFetchingModels.value = true;
  try {
    const models = await listAvailableGeminiModels(geminiApiKey.value.trim());
    if (models.length > 0) {
      availableModels.value = models;
      toast.success('Liste des modèles mise à jour !');
    }
  } catch (err: any) {
    console.error('Erreur récupération modèles:', err);
  } finally {
    isFetchingModels.value = false;
  }
};

const saveGeminiConfig = () => {
  setGeminiApiKey(geminiApiKey.value.trim());
  setGeminiModel(geminiModel.value);
  toast.success('Configuration Gemini enregistrée !');
  emit('data-updated');
};

const handleDataUpdated = async () => {
  await checkDbStatus();
  emit('data-updated');
};

const handleClearDatabase = async () => {
  await checkDbStatus();
  emit('data-updated');
};

const handleGenerateDemo = async () => {
  await generateDemoData();
  await checkDbStatus();
  emit('data-updated');
};
</script>

<template>
  <BaseSettings
    :db="db"
    :syncEngine="syncEngine"
    :clientId="clientId"
    :isDbEmpty="isDbEmpty"
    exportFileNamePrefix="bq-cook"
    @data-updated="handleDataUpdated"
    @clear-database="handleClearDatabase"
    @generate-demo="handleGenerateDemo"
  >
    <template #custom-content>
      <div class="custom-settings-content">
        <div class="view-header">
          <h2 class="text-xl font-bold flex-row gap-2">
            <Sparkles :size="22" class="text-primary" /> Assistant IA Culinaire (Google Gemini)
          </h2>
          <p class="text-sub text-sm">
            Configure l'intelligence artificielle pour obtenir des idées de repas adaptées à tes habitudes de courses, tes recettes oubliées et tes stocks.
          </p>
        </div>

        <div class="card glass mb-4">
          <div class="flex-row justify-between align-center mb-3">
            <h3 class="font-bold flex-row"><Sparkles :size="18" class="text-secondary" /> Clé API & Modèle Gemini</h3>
            <span class="badge badge-secondary text-xs">Partagé bq-hub</span>
          </div>
          <p class="text-xs text-muted mb-3">
            Utilise une clé API Google Gemini gratuite obtenue sur <a href="https://aistudio.google.com/app/apikey" target="_blank" class="text-primary underline">Google AI Studio</a>.
          </p>

          <div class="form-group mb-3">
            <label class="text-xs font-bold text-sub">Clé API Google Gemini</label>
            <input 
              v-model="geminiApiKey" 
              type="password" 
              placeholder="AIzaSy..." 
              class="input height-38" 
            />
          </div>

          <div class="form-group mb-3 mt-3">
            <div class="flex-row justify-between align-center mb-1">
              <label class="text-xs font-bold text-sub">Modèle d'IA</label>
              <button 
                type="button" 
                @click="refreshModels" 
                class="btn btn-secondary btn-sm text-xs flex-row gap-1"
                :disabled="isFetchingModels || !geminiApiKey"
              >
                <RefreshCw :size="12" :class="{ 'spin': isFetchingModels }" /> Actualiser
              </button>
            </div>
            <select v-model="geminiModel" class="select height-38">
              <option v-for="m in availableModels" :key="m.id" :value="m.id">{{ m.label }}</option>
            </select>
          </div>

          <button @click="saveGeminiConfig" class="btn btn-primary mt-4 w-100 height-38">
            Enregistrer la configuration Gemini
          </button>
        </div>
      </div>
    </template>
  </BaseSettings>
</template>

<style scoped lang="scss">
.custom-settings-content {
  margin-top: 3rem;
  width: 100%;
}

.view-header {
  margin-bottom: 1.5rem;
  border-bottom: 1px solid color-mix(in srgb, var(--color-white) 6%, transparent);
  padding-bottom: 1rem;
  width: 100%;
}

.height-38 {
  height: 38px;
}

.form-group {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  width: 100%;
  
  label {
    font-size: 0.8rem;
    color: var(--text-muted);
  }
}

.spin {
  animation: spin 1s linear infinite;
}

@keyframes spin {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}
</style>
