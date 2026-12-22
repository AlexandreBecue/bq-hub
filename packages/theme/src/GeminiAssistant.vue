<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue';
import { getGeminiApiKey, getGeminiModel } from './gemini';
import { Send, Sparkles, X, Check, Trash2 } from '@lucide/vue';

const props = defineProps<{ db: any; appName: string }>();
type Message = { role: 'user' | 'assistant'; text: string };
type Action = { type: 'create' | 'update'; collectionId: string; recordId?: string; summary: string; data: Record<string, unknown>; proposalId: string };

const sessionStorageKey = `bq-gemini-session:${props.appName}`;
const readSession = (): { messages: Message[]; actions: Action[]; prompt: string } => {
  try {
    const saved = JSON.parse(localStorage.getItem(sessionStorageKey) || '{}');
    return {
      messages: Array.isArray(saved.messages) ? saved.messages.filter((message: any) => ['user', 'assistant'].includes(message?.role) && typeof message?.text === 'string') : [],
      actions: Array.isArray(saved.actions) ? saved.actions.filter((action: any) => ['create', 'update'].includes(action?.type) && typeof action?.collectionId === 'string' && typeof action?.proposalId === 'string' && action?.data && typeof action.data === 'object') : [],
      prompt: typeof saved.prompt === 'string' ? saved.prompt : ''
    };
  } catch {
    return { messages: [], actions: [], prompt: '' };
  }
};
const savedSession = readSession();
const opened = ref(false);
const prompt = ref(savedSession.prompt);
const loading = ref(false);
const messages = ref<Message[]>(savedSession.messages);
const actions = ref<Action[]>(savedSession.actions);

const saveSession = () => {
  try {
    if (!messages.value.length && !actions.value.length && !prompt.value) {
      localStorage.removeItem(sessionStorageKey);
      return;
    }
    localStorage.setItem(sessionStorageKey, JSON.stringify({ messages: messages.value, actions: actions.value, prompt: prompt.value }));
  } catch (error) {
    console.warn(`Impossible de sauvegarder la conversation Gemini ${props.appName}:`, error);
  }
};
watch([messages, actions, prompt], saveSession, { deep: true, flush: 'sync' });
onBeforeUnmount(saveSession);

const tokenize = (text: string) => text.toLocaleLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').match(/[a-z0-9]{3,}/g) || [];

const buildContext = async (question: string) => {
  const collections = await props.db.collections.toArray();
  const terms = new Set(tokenize(question));
  const scored = collections.map((collection: any) => {
    const text = [collection.name, collection.description, ...(collection.fields || []).flatMap((field: any) => [field.name, field.key])].join(' ');
    const score = tokenize(text).reduce((sum, word) => sum + (terms.has(word) ? 2 : 0), 0);
    return { collection, score };
  }).sort((a: any, b: any) => b.score - a.score);
  const isLearn = props.appName === 'bq-learn';
  const collectionLimit = isLearn ? 12 : props.appName === 'bq-bank' ? 1 : props.appName === 'bq-cloth' ? 5 : 3;
  const relevant = scored.filter((entry: any) => entry.score > 0).slice(0, collectionLimit);
  const selected = isLearn ? scored.slice(0, collectionLimit) : relevant.length ? relevant : scored.slice(0, props.appName === 'bq-bank' ? 1 : props.appName === 'bq-cloth' ? 5 : 2);

  const contextCollections = await Promise.all(selected.map(async ({ collection }: any) => {
    const allRecords = await props.db.records.where('collectionId').equals(collection.id).toArray();
    const records = allRecords.filter((record: any) => !record.deletedAt).sort((a: any, b: any) => (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0));
    const fieldKeys = (collection.fields || []).map((field: any) => field.key).filter(Boolean).slice(0, isLearn ? 20 : 8);
    const compactRecords = records.slice(0, isLearn ? 200 : props.appName === 'bq-bank' ? 5 : props.appName === 'bq-cloth' ? 10 : 4).map((record: any) => {
      const data: Record<string, unknown> = {};
      for (const key of fieldKeys) {
        const value = record.data?.[key];
        if (value === undefined || value === null || typeof value === 'object' && !Array.isArray(value)) continue;
        data[key] = typeof value === 'string' ? value.slice(0, 120) : Array.isArray(value) ? value.slice(0, 6) : value;
      }
      return { id: record.id, updatedAt: record.updatedAt, data };
    });
    return {
      id: collection.id,
      name: collection.name,
      fields: (collection.fields || []).slice(0, isLearn ? 20 : 12).map((field: any) => ({ key: field.key, name: field.name, type: field.type, options: field.options?.slice(0, 12) })),
      records: compactRecords
    };
  }));

  // Hard cap the data sent to Gemini. Bank sends at most five records from one collection.
  let context = { collections: contextCollections };
  while (JSON.stringify(context).length > (isLearn ? 80000 : props.appName === 'bq-cloth' ? 10000 : 6000)) {
    const largest = context.collections.reduce((best, item) => item.records.length > best.records.length ? item : best, context.collections[0]);
    if (!largest?.records.length) break;
    largest.records.pop();
  }
  return context;
};

const send = async () => {
  const text = prompt.value.trim();
  if (!text || loading.value) return;
  const key = getGeminiApiKey();
  if (!key) {
    messages.value.push({ role: 'assistant', text: 'Ajoute une clé API Gemini dans les paramètres partagés pour commencer.' });
    return;
  }
  const history = [...messages.value];
  messages.value.push({ role: 'user', text });
  prompt.value = '';
  loading.value = true;
  try {
    const context = await buildContext(text);
    const isLearn = props.appName === 'bq-learn';
    const systemInstruction = `Tu es l'assistant Gemini de ${props.appName}. Réponds en français. Le contexte fourni décrit les données de l'application : appuie-toi dessus pour identifier les collections, les enregistrements existants et les changements à effectuer. Tu peux utiliser tes connaissances générales fiables pour répondre aux demandes de contenu (par exemple des pays et capitales) ; ne demande pas à l'utilisateur de fournir lui-même une liste de faits que tu peux établir. Si une notion est réellement ambiguë, annonce brièvement le critère retenu et avance avec l'interprétation la plus courante. Ne prétends jamais qu'une donnée existe si elle n'apparaît pas dans le contexte.
${isLearn ? 'Pour bq-learn, quand l’utilisateur demande de compléter un deck, repère le deck d’après son nom et sa description, examine toutes les flashcards fournies qui lui sont liées, puis propose les cartes manquantes en évitant les doublons. Pour « tous les pays européens », utilise la liste usuelle des États souverains généralement considérés européens, en incluant les États transcontinentaux et en signalant le cas particulier du Kosovo dans ta réponse. Crée les cartes par lots si nécessaire, sans demander à l’utilisateur de recopier la liste.' : ''}
Tu peux préparer des créations ou modifications, mais ne supprime jamais de données. Retourne uniquement un JSON strict: {"reply":"réponse naturelle","actions":[{"type":"create|update","collectionId":"id exact du contexte","recordId":"id exact requis pour update","summary":"changement résumé","data":{}}]}.
Ne propose une action que si l'utilisateur la demande ou demande explicitement une suggestion de changement. Pour chaque création/modification, utilise uniquement les champs du schéma de la collection, conserve les valeurs existantes lors d'une modification, et n'invente pas d'identifiants. Chaque action sera affichée et appliquée seulement après confirmation de l'utilisateur. ${isLearn ? 'Tu peux proposer jusqu’à 50 actions par réponse pour compléter un deck ; si le travail dépasse cette limite, indique clairement qu’il reste un lot à proposer et continue au message suivant sans répéter les actions déjà proposées.' : 'Maximum 3 actions par réponse.'} Ne répète pas les actions des messages précédents.`;
    const contents = [
      ...history.slice(-4).map(message => ({ role: message.role === 'assistant' ? 'model' : 'user', parts: [{ text: message.text.slice(0, 600) }] })),
      { role: 'user', parts: [{ text: `CONTEXTE PERTINENT (taille plafonnée):\n${JSON.stringify(context)}\n\nDemande: ${text.slice(0, 2000)}` }] }
    ];
    let response!: Response;
    let lastStatus = 0;
    for (let attempt = 0; attempt < 3; attempt++) {
      const controller = new AbortController();
      const timeout = window.setTimeout(() => controller.abort(), 45000);
      try {
        response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${getGeminiModel()}:generateContent?key=${key}`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: controller.signal,
          body: JSON.stringify({ systemInstruction: { parts: [{ text: systemInstruction }] }, contents, generationConfig: { responseMimeType: 'application/json', temperature: 0.4, maxOutputTokens: isLearn ? 12000 : 4096 } })
        });
      } catch (error: any) {
        if (error?.name === 'AbortError') throw new Error('Gemini ne répond pas après 45 secondes. Vérifie le modèle sélectionné ou réessaie.');
        throw error;
      } finally {
        window.clearTimeout(timeout);
      }
      if (response.ok || response.status < 500 && response.status !== 429) break;
      lastStatus = response.status;
      if (attempt < 2) await new Promise(resolve => window.setTimeout(resolve, 800 * (attempt + 1)));
    }
    if (!response!.ok) throw new Error(`Erreur Gemini (${lastStatus || response!.status}). Le service a échoué après trois tentatives.`);
    const result = await response.json();
    const parsed = JSON.parse(result.candidates?.[0]?.content?.parts?.[0]?.text || '{}');
    messages.value.push({ role: 'assistant', text: String(parsed.reply || 'Comment puis-je t’aider ?') });
    const validCollectionIds = new Set(context.collections.map(collection => collection.id));
    const proposals = Array.isArray(parsed.actions) ? parsed.actions.filter((action: any) =>
      ['create', 'update'].includes(action?.type) && validCollectionIds.has(action.collectionId) && action.data && typeof action.data === 'object' && typeof action.summary === 'string' && (action.type !== 'update' || typeof action.recordId === 'string')
    ).slice(0, props.appName === 'bq-learn' ? 50 : 3) : [];
    actions.value.push(...proposals.map((action: any, index: number) => ({ ...action, proposalId: `${Date.now()}-${index}` })));
  } catch (error: any) {
    console.error(`Erreur assistant Gemini ${props.appName}:`, error);
    messages.value.push({ role: 'assistant', text: error.message || 'Impossible de contacter Gemini.' });
  } finally {
    loading.value = false;
  }
};

const applyAction = async (action: Action) => {
  try {
    const collection = await props.db.collections.get(action.collectionId);
    if (!collection) throw new Error('Collection introuvable.');
    const allowedKeys = new Set((collection.fields || []).map((field: any) => field.key));
    const data = Object.fromEntries(Object.entries(action.data).filter(([field]) => allowedKeys.has(field)));
    if (!Object.keys(data).length) throw new Error('La proposition ne contient aucun champ reconnu par cette collection.');
    // Vue wraps proposal objects in proxies; IndexedDB structured clone cannot store them.
    const safeData = JSON.parse(JSON.stringify(data));
    if (action.type === 'update') {
      const existing = await props.db.records.get(action.recordId);
      if (!existing || existing.collectionId !== action.collectionId || existing.deletedAt) throw new Error('Enregistrement introuvable ou supprimé.');
      await props.db.records.update(action.recordId, { data: { ...existing.data, ...safeData }, updatedAt: Date.now() });
    } else {
      const now = Date.now();
      const id = `rec-${globalThis.crypto?.randomUUID?.() || Math.random().toString(36).slice(2)}`;
      await props.db.records.add({ id, collectionId: action.collectionId, data: safeData, createdAt: now, updatedAt: now });
    }
    actions.value = actions.value.filter(item => item.proposalId !== action.proposalId);
    messages.value.push({ role: 'assistant', text: `Appliqué : ${action.summary}` });
  } catch (error: any) {
    messages.value.push({ role: 'assistant', text: error.message || 'Impossible d’appliquer la proposition.' });
  }
};

const applyAllActions = async () => {
  for (const action of [...actions.value]) await applyAction(action);
};

const close = () => { opened.value = false; };
const endConversation = () => {
  messages.value = [];
  actions.value = [];
  prompt.value = '';
  opened.value = false;
  localStorage.removeItem(sessionStorageKey);
};
</script>

<template>
  <div class="gemini-assistant-entry">
    <button class="btn btn-secondary flex-row align-center gap-2" @click="opened = true">
      <Sparkles :size="16" /> Assistant Gemini
    </button>
    <div v-if="opened" class="assistant-overlay" @click.self="close">
      <section class="assistant-modal card glass">
        <header class="assistant-header"><h2><Sparkles :size="18" /> Assistant Gemini · {{ appName }}</h2><div class="assistant-header-actions"><button class="btn btn-secondary btn-sm" :disabled="loading" title="Effacer la conversation et les propositions en attente" @click="endConversation"><Trash2 :size="14" /> Terminer la tâche</button><button class="btn btn-neutral btn-sm" title="Fermer la fenêtre, la conversation sera conservée" @click="close"><X :size="16" /></button></div></header>
        <div class="assistant-thread">
          <div v-for="(message, index) in messages" :key="index" class="assistant-message" :class="message.role"><strong>{{ message.role === 'user' ? 'Toi' : 'Gemini' }}</strong><p>{{ message.text }}</p></div>
          <article v-for="action in actions" :key="action.proposalId" class="card glass proposal">
            <strong>Proposition à vérifier</strong><p>{{ action.summary }}</p>
            <details><summary>Champs proposés</summary><pre>{{ JSON.stringify(action.data, null, 2) }}</pre></details>
            <div class="flex-row gap-2 mt-2"><button class="btn btn-primary btn-sm" @click="applyAction(action)"><Check :size="14" /> Confirmer</button><button class="btn btn-neutral btn-sm" @click="actions = actions.filter(item => item.proposalId !== action.proposalId)"><Trash2 :size="14" /> Refuser</button></div>
          </article>
          <div v-if="appName === 'bq-learn' && actions.length > 1" class="flex-row justify-end">
            <button class="btn btn-primary btn-sm" @click="applyAllActions"><Check :size="14" /> Confirmer toutes les propositions ({{ actions.length }})</button>
          </div>
          <p v-if="loading" class="text-sub">Gemini prépare sa réponse…</p>
        </div>
        <form class="assistant-compose" @submit.prevent="send"><textarea v-model="prompt" rows="3" placeholder="Pose une question ou demande une modification…" :disabled="loading" /><button class="btn btn-primary" :disabled="loading || !prompt.trim()"><Send :size="15" /> Envoyer</button></form>
      </section>
    </div>
  </div>
</template>

<style scoped lang="scss">
.gemini-assistant-entry { margin-top: 1.5rem; }
.assistant-overlay { position: fixed; inset: 0; z-index: 2100; display: grid; place-items: center; padding: 1rem; background: color-mix(in srgb, var(--color-black) 72%, transparent); }
.assistant-modal { width: min(720px, 100%); max-height: 88vh; display: flex; flex-direction: column; padding: 1rem; }
.assistant-header { display: flex; justify-content: space-between; align-items: center; gap: .75rem; }
.assistant-header-actions { display: flex; align-items: center; gap: .5rem; }
.assistant-header h2 { display: flex; align-items: center; gap: .5rem; margin: 0; font-size: 1.05rem; }
.assistant-thread { display: flex; flex-direction: column; gap: .75rem; overflow-y: auto; padding: 1rem 0; }
.assistant-message, .proposal { padding: .75rem; border: 1px solid var(--border-color); border-radius: var(--radius-md); background: color-mix(in srgb, var(--color-white) 3%, transparent); }
.assistant-message.user { margin-left: 1.5rem; border-color: color-mix(in srgb, var(--color-primary) 30%, transparent); }
.assistant-message.assistant { margin-right: 1.5rem; }
.assistant-message p, .proposal p { margin: .25rem 0 0; white-space: pre-wrap; }
.assistant-compose { display: flex; align-items: flex-end; gap: .75rem; }
.assistant-compose textarea { flex: 1; min-width: 0; resize: vertical; padding: .65rem; border: 1px solid var(--border-color); border-radius: var(--radius-sm); background: var(--color-bg-card); color: var(--text-primary); }
pre { max-height: 180px; overflow: auto; white-space: pre-wrap; overflow-wrap: anywhere; font-size: .75rem; }
@media(max-width: 560px) { .assistant-header { align-items: flex-start; } .assistant-header-actions { flex-direction: column-reverse; align-items: flex-end; } .assistant-compose { flex-direction: column; align-items: stretch; } .assistant-compose button { align-self: flex-end; } }
</style>
