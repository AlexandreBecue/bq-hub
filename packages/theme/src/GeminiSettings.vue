<script setup lang="ts">
import { ref } from 'vue';
import { getGeminiApiKey, getGeminiModel, listAvailableGeminiModels, setGeminiApiKey, setGeminiModel } from './gemini';
import { KeyRound, RefreshCw, Sparkles } from '@lucide/vue';
import GeminiAssistant from './GeminiAssistant.vue';

const props = defineProps<{ db: any; appName: string }>();

const apiKey = ref(getGeminiApiKey());
const model = ref(getGeminiModel());
const models = ref<Array<{ id: string; label: string }>>([{ id: getGeminiModel(), label: getGeminiModel() }]);
const loading = ref(false);
const message = ref('');
const isError = ref(false);

const save = () => {
  setGeminiApiKey(apiKey.value);
  setGeminiModel(model.value);
  message.value = 'Configuration Gemini enregistrée dans ce navigateur.';
  isError.value = false;
};

const loadModels = async () => {
  if (!apiKey.value.trim()) {
    message.value = 'Renseigne une clé API pour charger les modèles.';
    isError.value = true;
    return;
  }
  loading.value = true;
  message.value = '';
  try {
    const available = await listAvailableGeminiModels(apiKey.value.trim());
    if (!available.length) throw new Error('Aucun modèle Gemini compatible trouvé.');
    models.value = available;
    if (!available.some(item => item.id === model.value)) model.value = available[0].id;
    message.value = `${available.length} modèles disponibles.`;
    isError.value = false;
  } catch (error: any) {
    message.value = error.message || 'Erreur lors du chargement des modèles.';
    isError.value = true;
  } finally {
    loading.value = false;
  }
};
</script>

<template>
  <section class="card glass gemini-settings-card">
    <div class="gemini-heading">
      <div>
        <h2><Sparkles :size="18" /> Configuration Gemini</h2>
        <p>Cette configuration est partagée par les applications bq sur cette origine et reste dans le stockage local du navigateur.</p>
      </div>
      <button type="button" class="btn btn-secondary btn-sm" :disabled="loading || !apiKey.trim()" @click="loadModels">
        <RefreshCw :size="14" :class="{ spinning: loading }" /> Charger les modèles
      </button>
    </div>
    <div class="gemini-settings-grid">
      <label class="form-group">
        <span>Clé API Google Gemini</span>
        <span class="input-with-icon"><KeyRound :size="15" /><input v-model="apiKey" type="password" autocomplete="off" placeholder="Clé API Gemini" /></span>
      </label>
      <label class="form-group">
        <span>Modèle partagé</span>
        <select v-model="model" class="select">
          <option v-for="item in models" :key="item.id" :value="item.id">{{ item.label }}</option>
          <option v-if="!models.some(item => item.id === model)" :value="model">{{ model }}</option>
        </select>
      </label>
    </div>
    <div class="gemini-actions">
      <p v-if="message" class="text-xs" :class="isError ? 'text-danger' : 'text-success'">{{ message }}</p>
      <div class="gemini-action-buttons">
        <GeminiAssistant :db="props.db" :app-name="props.appName" />
        <button type="button" class="btn btn-primary btn-sm" @click="save">Enregistrer</button>
      </div>
    </div>
  </section>
</template>

<style scoped lang="scss">
.gemini-settings-card { margin-bottom: 1.5rem; }
.gemini-heading, .gemini-settings-grid, .gemini-actions { display: flex; justify-content: space-between; align-items: center; gap: 1rem; }
.gemini-heading h2 { display: flex; align-items: center; gap: .5rem; margin: 0 0 .35rem; font-size: 1rem; }
.gemini-heading p { margin: 0; color: var(--text-muted); font-size: .8rem; }
.gemini-settings-grid { align-items: end; margin-top: 1rem; }
.form-group { display: flex; flex: 1; min-width: 0; flex-direction: column; gap: .35rem; font-size: .8rem; color: var(--text-muted); }
.input-with-icon { display: flex; align-items: center; gap: .5rem; height: 38px; padding: 0 .65rem; border: 1px solid var(--border-color); border-radius: var(--radius-sm); color: var(--text-muted); }
.input-with-icon input { width: 100%; min-width: 0; border: 0; outline: 0; background: transparent; color: var(--text-primary); }
.gemini-actions { margin-top: .75rem; }
.gemini-actions p { margin: 0; }
.gemini-action-buttons { display: flex; align-items: center; gap: .75rem; }
.gemini-action-buttons :deep(.gemini-assistant-entry) { margin-top: 0; }
.spinning { animation: spin 1s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
@media (max-width: 700px) { .gemini-heading, .gemini-settings-grid { align-items: stretch; flex-direction: column; } .gemini-heading button { align-self: flex-start; } }
</style>
