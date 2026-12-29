<script setup lang="ts">
import { ref, computed, onMounted, toRaw } from 'vue';
import { db, generateId, type RecordEntry } from '../db';
import { 
  PLANNING_COL_ID, 
  RECIPES_COL_ID,
  STOCK_COL_ID,
  getPlanningRecords, 
  getRecipeRecords, 
  getStockRecords, 
  runStockAutomations, 
  consumeMealWithLeftovers,
  formatToFrenchDate 
} from '../db/queries';
import { 
  Plus, 
  Trash2, 
  Calendar, 
  User, 
  X, 
  Play, 
  Edit2, 
  AlertTriangle, 
  Check, 
  Copy, 
  UtensilsCrossed,
  Sparkles,
  Send,
} from '@lucide/vue';
import { useToast } from '@bq/theme/useToast';
import { openGoogleCalendar } from '@bq/theme/calendar';
import { 
  chatWithCookAssistant,
  buildCulinaryContext,
  type CookAssistantAction,
  type CookAssistantContext,
  getGeminiApiKey
} from '../services/gemini';

const toast = useToast();

const planningList = ref<RecordEntry[]>([]);
const recipes = ref<RecordEntry[]>([]);
const stockItems = ref<RecordEntry[]>([]);

// Active sub-tab
const activeTab = ref<'upcoming' | 'consumed' | 'all'>('upcoming');

// Add/Edit Planning Modal States
const showAddModal = ref(false);
const editingPlanningId = ref<string | null>(null);

const formDate = ref(new Date().toISOString().split('T')[0]);
const formMoment = ref<'Midi' | 'Soir' | 'Autre'>('Midi');
const formStatut = ref<'Prévu' | 'Préparé' | 'Consommé'>('Prévu');
const formRepasId = ref('');
const formTitre = ref('');
const formConvives = ref(1);
const formIngredients = ref<string[]>([]);
const formIngredientQuantities = ref<Record<string, number>>({});
const ingredientSearch = ref('');
const formCommentaire = ref('');

// Gemini AI Assistant State
const showGeminiModal = ref(false);
const geminiPrompt = ref('');
const geminiLoading = ref(false);
const geminiMessages = ref<Array<{ role: 'user' | 'assistant'; text: string }>>([]);
const pendingGeminiActions = ref<Array<CookAssistantAction & { proposalId: string }>>([]);

const geminiPills = [
  'Propose-moi des idées de repas à partir de mon stock et de mes habitudes.',
  'Quelles recettes n’ai-je pas cuisinées depuis longtemps ?',
  'Quels ingrédients devrais-je bientôt racheter ?'
];

// Filter out non-food categories (hygiène, bazar, etc.) while preserving any manually selected items
const isNonFoodCategory = (cat?: string): boolean => {
  if (!cat) return false;
  const c = cat.toLowerCase();
  return c.includes('hygiène') || c.includes('hygiene') || c.includes('entretien') || c.includes('bazar');
};

const foodStockItems = computed(() => {
  return stockItems.value.filter(item => {
    if (formIngredients.value.includes(item.id!)) {
      return true;
    }
    return !isNonFoodCategory(item.data.categorie);
  });
});

const filteredFoodStockItems = computed(() => {
  const query = ingredientSearch.value.trim().toLocaleLowerCase();
  if (!query) return foodStockItems.value;
  return foodStockItems.value.filter(item => String(item.data.nom || '').toLocaleLowerCase().includes(query));
});

// Consume Modal & Leftovers States
const showConsumeModal = ref(false);
const mealToConsume = ref<RecordEntry | null>(null);
const consumedPartsInput = ref('1');
const consumeForm = ref({
  titre: '',
  consumedParts: 1,
  hasLeftovers: false,
  leftoverParts: 0,
  leftoverDate: '',
  leftoverMoment: 'Midi' as 'Midi' | 'Soir' | 'Autre',
  leftoverComment: ''
});

interface MissingIngredient {
  id: string;
  nom: string;
  disponible: number;
  requis: number;
  unite: string;
}

const getRecipeName = (recipeId?: string): string => {
  if (!recipeId) return 'Repas inconnu';
  const found = recipes.value.find(r => r.id === recipeId);
  return found?.data.nom || 'Repas inconnu';
};

const getMealTitle = (rec?: RecordEntry | null): string => {
  if (!rec || !rec.data) return 'Repas inconnu';
  if (rec.data.titre && String(rec.data.titre).trim()) {
    return String(rec.data.titre).trim();
  }
  return getRecipeName(rec.data.repas);
};

const getMissingIngredients = (rec: RecordEntry): MissingIngredient[] => {
  if (rec.data.statut === 'Consommé' || rec.data.stock_decremente) {
    return [];
  }

  const ingredients = rec.data.ingredients_consommes || [];
  const convives = Number(rec.data.convives) || 1;
  const missing: MissingIngredient[] = [];

  for (const ingId of ingredients) {
    const stockItem = stockItems.value.find(item => item.id === ingId);
    if (stockItem) {
      const currentStock = Number(stockItem.data.quantite) || 0;
      const portionStd = Number(stockItem.data.quantite_standard_portion) || 1;
      const requiredQty = convives * portionStd;

      if (currentStock < requiredQty) {
        missing.push({
          id: ingId,
          nom: stockItem.data.nom,
          disponible: currentStock,
          requis: requiredQty,
          unite: stockItem.data.unite || 'unité'
        });
      }
    } else {
      missing.push({
        id: ingId,
        nom: 'Produit non répertorié',
        disponible: 0,
        requis: convives,
        unite: 'unité'
      });
    }
  }

  return missing;
};

const loadData = async () => {
  planningList.value = await getPlanningRecords();
  recipes.value = await getRecipeRecords();
  stockItems.value = await getStockRecords();
};

onMounted(() => {
  loadData();
});

// Ordering moments chronologically and reverse chronologically
const MOMENT_ORDER_ASC: Record<string, number> = { 'Midi': 1, 'Soir': 2, 'Autre': 3 };
const MOMENT_ORDER_DESC: Record<string, number> = { 'Autre': 1, 'Soir': 2, 'Midi': 3 };

// Upcoming Meals: Prévus & Préparés (Ascending: closest date first)
const upcomingMeals = computed(() => {
  return planningList.value
    .filter(r => r.data.statut !== 'Consommé')
    .sort((a, b) => {
      const dateA = String(a.data.date || '');
      const dateB = String(b.data.date || '');
      if (dateA !== dateB) {
        return dateA.localeCompare(dateB);
      }
      const ordA = MOMENT_ORDER_ASC[a.data.moment] || 99;
      const ordB = MOMENT_ORDER_ASC[b.data.moment] || 99;
      return ordA - ordB;
    });
});

// Consumed Meals: Sorted by date desc then moment desc (most recent first)
const consumedMeals = computed(() => {
  return planningList.value
    .filter(r => r.data.statut === 'Consommé')
    .sort((a, b) => {
      const dateA = String(a.data.date || '');
      const dateB = String(b.data.date || '');
      if (dateA !== dateB) {
        return dateB.localeCompare(dateA);
      }
      const ordA = MOMENT_ORDER_DESC[a.data.moment] || 99;
      const ordB = MOMENT_ORDER_DESC[b.data.moment] || 99;
      return ordA - ordB;
    });
});

// Filtered list according to current tab
const displayedMeals = computed(() => {
  if (activeTab.value === 'upcoming') return upcomingMeals.value;
  if (activeTab.value === 'consumed') return consumedMeals.value;
  return planningList.value; // all meals
});

const onRepasChange = () => {
  if (!formRepasId.value) {
    return;
  }
  const selectedRecipe = recipes.value.find(r => r.id === formRepasId.value);
  if (selectedRecipe) {
    if (!formTitre.value || recipes.value.some(r => r.data.nom === formTitre.value)) {
      formTitre.value = selectedRecipe.data.nom || '';
    }
    if (selectedRecipe.data.ingredients) {
      formIngredients.value = [...selectedRecipe.data.ingredients];
      const rQuantities = selectedRecipe.data.ingredients_quantites || {};
      const conv = Math.max(1, Number(formConvives.value) || 1);
      const qObj: Record<string, number> = {};
      formIngredients.value.forEach(id => {
        const perPart = Number(rQuantities[id]) || 1;
        qObj[id] = Math.round(perPart * conv * 100) / 100;
      });
      formIngredientQuantities.value = qObj;
    }
  }
};

const onConvivesChange = () => {
  const conv = Math.max(1, Number(formConvives.value) || 1);
  const selectedRecipe = recipes.value.find(r => r.id === formRepasId.value);
  const rQuantities = selectedRecipe?.data.ingredients_quantites || {};
  formIngredients.value.forEach(id => {
    const perPart = Number(rQuantities[id]) || 1;
    formIngredientQuantities.value[id] = Math.round(perPart * conv * 100) / 100;
  });
};

const onPlanningIngredientCheckChanged = (id: string) => {
  if (formIngredients.value.includes(id)) {
    if (formIngredientQuantities.value[id] === undefined) {
      const selectedRecipe = recipes.value.find(r => r.id === formRepasId.value);
      const perPart = Number(selectedRecipe?.data.ingredients_quantites?.[id]) || 1;
      formIngredientQuantities.value[id] = Math.round(perPart * (Number(formConvives.value) || 1) * 100) / 100;
    }
  } else {
    delete formIngredientQuantities.value[id];
  }
};

const openAddModal = () => {
  editingPlanningId.value = null;
  formDate.value = new Date().toISOString().split('T')[0];
  formMoment.value = 'Midi';
  formStatut.value = 'Prévu';
  formRepasId.value = '';
  formTitre.value = '';
  formConvives.value = 1;
  formIngredients.value = [];
  formIngredientQuantities.value = {};
  ingredientSearch.value = '';
  formCommentaire.value = '';
  showAddModal.value = true;
};

const openEditModal = (rec: RecordEntry) => {
  editingPlanningId.value = rec.id || null;
  formDate.value = rec.data.date || new Date().toISOString().split('T')[0];
  formMoment.value = rec.data.moment || 'Midi';
  formStatut.value = rec.data.statut || 'Prévu';
  formRepasId.value = rec.data.repas || '';
  formTitre.value = rec.data.titre || getRecipeName(rec.data.repas);
  formConvives.value = Number(rec.data.convives) || 1;
  formCommentaire.value = rec.data.commentaire || '';
  formIngredients.value = [...(rec.data.ingredients_consommes || [])];
  formIngredientQuantities.value = { ...(rec.data.quantites_consommees || {}) };
  formIngredients.value.forEach(id => {
    if (formIngredientQuantities.value[id] === undefined) {
      formIngredientQuantities.value[id] = 1;
    }
  });
  ingredientSearch.value = '';
  showAddModal.value = true;
};

// Duplicate meal (consumed or planned) as a new planning entry
const openDuplicateModal = (rec: RecordEntry) => {
  editingPlanningId.value = null; // Create mode
  formDate.value = new Date().toISOString().split('T')[0];
  formMoment.value = rec.data.moment || 'Midi';
  formStatut.value = 'Prévu';
  formRepasId.value = rec.data.repas || '';
  formTitre.value = rec.data.titre || getRecipeName(rec.data.repas);
  formConvives.value = Number(rec.data.convives) || 1;
  formCommentaire.value = rec.data.commentaire || '';
  formIngredients.value = [...(rec.data.ingredients_consommes || [])];
  formIngredientQuantities.value = { ...(rec.data.quantites_consommees || {}) };
  ingredientSearch.value = '';
  showAddModal.value = true;
  toast.info('Repas dupliqué en nouveau projet ! Ajuste la date et enregistre.');
};

const handleSavePlanning = async () => {
  if (!formRepasId.value && !formTitre.value.trim()) {
    toast.warning('Le choix d\'une recette ou la saisie d\'un titre est obligatoire.');
    return;
  }

  const selectedRecipe = recipes.value.find(r => r.id === formRepasId.value);
  const finalTitle = formTitre.value.trim() || selectedRecipe?.data.nom || 'Repas';

  try {
    if (editingPlanningId.value) {
      await db.records.update(editingPlanningId.value, {
        'data.date': formDate.value,
        'data.moment': formMoment.value,
        'data.statut': formStatut.value,
        'data.repas': formRepasId.value,
        'data.titre': finalTitle,
        'data.convives': formConvives.value || 1,
        'data.ingredients_consommes': [...formIngredients.value],
        'data.quantites_consommees': { ...formIngredientQuantities.value },
        'data.commentaire': formCommentaire.value.trim(),
        updatedAt: Date.now()
      });

      const updated = await db.records.get(editingPlanningId.value);
      if (updated && (formStatut.value === 'Préparé' || formStatut.value === 'Consommé')) {
        await runStockAutomations(updated, false);
      }

      toast.success('Repas modifié avec succès !');
    } else {
      const record: RecordEntry = {
        id: `rec-${generateId()}`,
        collectionId: PLANNING_COL_ID,
        data: {
          date: formDate.value,
          moment: formMoment.value,
          statut: formStatut.value,
          repas: formRepasId.value,
          titre: finalTitle,
          convives: formConvives.value || 1,
          ingredients_consommes: [...formIngredients.value],
          quantites_consommees: { ...formIngredientQuantities.value },
          stock_decremente: false,
          commentaire: formCommentaire.value.trim()
        },
        createdAt: Date.now(),
        updatedAt: Date.now()
      };
      await db.records.add(record);

      if (formStatut.value === 'Préparé' || formStatut.value === 'Consommé') {
        await runStockAutomations(record, true);
      }

      toast.success('Repas planifié avec succès !');
    }

    showAddModal.value = false;
    editingPlanningId.value = null;
    await loadData();
  } catch (err) {
    console.error('Erreur lors de la planification du repas:', err);
  }
};

const handleDeletePlanning = async (id: string) => {
  try {
    await db.records.update(id, { deletedAt: Date.now(), updatedAt: Date.now() });
    await loadData();
    toast.success('Repas supprimé du planning.');
  } catch (err) {
    console.error('Erreur lors de la suppression:', err);
  }
};

// Open Consumption Modal with Leftovers Management
const openConsumeModal = (rec: RecordEntry) => {
  mealToConsume.value = rec;
  const initial = Number(rec.data.convives) || 1;
  consumedPartsInput.value = String(initial);
  consumeForm.value.consumedParts = initial;
  consumeForm.value.hasLeftovers = false;
  consumeForm.value.leftoverParts = 0;

  // Determine smart default date & moment for leftovers
  const mealDate = rec.data.date || new Date().toISOString().split('T')[0];
  if (rec.data.moment === 'Midi') {
    consumeForm.value.leftoverDate = mealDate;
    consumeForm.value.leftoverMoment = 'Soir';
  } else {
    // Tomorrow noon
    try {
      const d = new Date(mealDate);
      if (!isNaN(d.getTime())) {
        d.setDate(d.getDate() + 1);
        consumeForm.value.leftoverDate = d.toISOString().split('T')[0];
      } else {
        consumeForm.value.leftoverDate = new Date().toISOString().split('T')[0];
      }
    } catch {
      consumeForm.value.leftoverDate = new Date().toISOString().split('T')[0];
    }
    consumeForm.value.leftoverMoment = 'Midi';
  }

  const recipeName = getMealTitle(rec);
  consumeForm.value.titre = recipeName;
  consumeForm.value.leftoverComment = String(rec.data.commentaire || '');
  showConsumeModal.value = true;
};

const onConsumedPartsInput = () => {
  if (!mealToConsume.value) return;
  if (!consumedPartsInput.value.trim()) return;
  const initial = Number(mealToConsume.value.data.convives) || 1;
  let val = Number(consumedPartsInput.value);
  if (!Number.isFinite(val)) return;
  if (val < 1) val = 1;
  if (val > initial) val = initial;
  consumedPartsInput.value = String(val);
  consumeForm.value.consumedParts = val;

  const diff = initial - val;
  if (diff > 0) {
    consumeForm.value.hasLeftovers = true;
    consumeForm.value.leftoverParts = diff;
  } else {
    consumeForm.value.hasLeftovers = false;
    consumeForm.value.leftoverParts = 0;
  }
};

const adjustConsumedParts = (amount: number) => {
  if (!mealToConsume.value) return;
  const max = Number(mealToConsume.value.data.convives) || 1;
  const current = Number(consumedPartsInput.value) || 0;
  consumedPartsInput.value = String(Math.min(max, Math.max(1, current + amount)));
  onConsumedPartsInput();
};

const handleConfirmConsume = async () => {
  if (!mealToConsume.value) return;

  const maxParts = Number(mealToConsume.value.data.convives) || 1;
  const consumedParts = Number(consumedPartsInput.value);
  if (!Number.isInteger(consumedParts) || consumedParts < 1 || consumedParts > maxParts) {
    toast.warning(`Saisis un nombre de parts entre 1 et ${maxParts}.`);
    return;
  }
  consumeForm.value.consumedParts = consumedParts;

  if (consumeForm.value.hasLeftovers && consumeForm.value.leftoverParts > 0) {
    if (!consumeForm.value.leftoverDate) {
      toast.warning('Veuillez renseigner la date pour les restes.');
      return;
    }
  }

  try {
    const rawMeal = toRaw(mealToConsume.value);
    await consumeMealWithLeftovers({
      mealRecord: rawMeal,
      consumedParts,
      hasLeftovers: Boolean(consumeForm.value.hasLeftovers),
      leftoverParts: Number(consumeForm.value.leftoverParts) || 0,
      leftoverDate: consumeForm.value.leftoverDate,
      leftoverMoment: consumeForm.value.leftoverMoment,
      leftoverComment: consumeForm.value.leftoverComment,
      titre: consumeForm.value.titre
    });

    showConsumeModal.value = false;
    const partsDone = consumeForm.value.consumedParts;
    const partsLeft = consumeForm.value.leftoverParts;

    if (consumeForm.value.hasLeftovers && partsLeft > 0) {
      toast.success(`Repas consommé (${partsDone} part${partsDone > 1 ? 's' : ''}) ! ${partsLeft} part${partsLeft > 1 ? 's' : ''} restante(s) ajoutée(s) au statut "Préparé".`);
    } else {
      toast.success('Repas consommé ! Les stocks ont été déduits.');
    }

    mealToConsume.value = null;
    await loadData();
  } catch (err) {
    console.error('Erreur lors de la consommation:', err);
    toast.error('Erreur lors de la consommation du repas.');
  }
};

// Google Calendar Integration for planned meals
const handleAddToCalendar = (rec: RecordEntry) => {
  const recipeName = getMealTitle(rec);
  const moment = rec.data.moment || 'Midi';
  const startTime = moment === 'Soir' ? '19:30' : (moment === 'Midi' ? '12:30' : '09:00');

  openGoogleCalendar({
    title: `Repas : ${recipeName}`,
    startDate: rec.data.date,
    startTime,
    durationMinutes: 60,
    details: `Menu prévu : ${recipeName}\nConvives : ${rec.data.convives || 1} pers\nMoment : ${moment}${rec.data.commentaire ? '\nNotes : ' + rec.data.commentaire : ''}`
  });
  toast.info('Ouverture de Google Agenda...');
};

const openGeminiModal = () => {
  if (!getGeminiApiKey()) toast.warning('Configure ta clé API Gemini dans les Paramètres.');
  geminiMessages.value = [{ role: 'assistant', text: 'Salut ! Je peux suggérer des repas, répondre à tes questions sur tes recettes et tes stocks, ou préparer des changements à valider.' }];
  pendingGeminiActions.value = [];
  geminiPrompt.value = '';
  showGeminiModal.value = true;
};

defineExpose({ openGeminiModal });

const buildAssistantContext = async (): Promise<CookAssistantContext> => {
  const culinaryContext = await buildCulinaryContext();
  return {
    stock: stockItems.value.filter(item => item.id).map(item => ({
      id: item.id!, nom: String(item.data.nom || ''), categorie: item.data.categorie,
      unite: item.data.unite, quantite: Number(item.data.quantite) || 0,
      seuil_d_alerte: Number(item.data.seuil_d_alerte) || 0
    })),
    recipes: recipes.value.filter(recipe => recipe.id).map(recipe => ({
      id: recipe.id!, nom: String(recipe.data.nom || ''),
      ingredients: Array.isArray(recipe.data.ingredients) ? recipe.data.ingredients : [],
      temps_de_preparation: Number(recipe.data.temps_de_preparation) || 0,
      temps_de_cuisson: Number(recipe.data.temps_de_cuisson) || 0
    })),
    meals: planningList.value.filter(meal => meal.id).slice(0, 100).map(meal => ({
      id: meal.id!, date: String(meal.data.date || ''), moment: String(meal.data.moment || ''),
      statut: String(meal.data.statut || ''), titre: String(meal.data.titre || ''),
      recetteId: String(meal.data.repas || ''),
      ingredients: Array.isArray(meal.data.ingredients_consommes) ? meal.data.ingredients_consommes : [],
      convives: Number(meal.data.convives) || 1, commentaire: String(meal.data.commentaire || '')
    })),
    frequentProducts: culinaryContext.frequentlyPurchased,
    pendingProposals: pendingGeminiActions.value.map(({ type, summary, data }) => ({ type, summary, data }))
  };
};

const sendGeminiMessage = async (quickMessage?: string) => {
  const message = (quickMessage || geminiPrompt.value).trim();
  if (!message) return;
  if (!getGeminiApiKey()) {
    toast.warning('Configure ta clé API Gemini dans les Paramètres.');
    return;
  }
  const previousMessages = [...geminiMessages.value];
  geminiMessages.value.push({ role: 'user', text: message });
  geminiPrompt.value = '';
  geminiLoading.value = true;
  try {
    const response = await chatWithCookAssistant(message, previousMessages, await buildAssistantContext());
    geminiMessages.value.push({ role: 'assistant', text: response.reply });
    pendingGeminiActions.value.push(...response.actions.map((action, index) => ({
      ...action,
      proposalId: `${Date.now()}-${index}-${Math.random().toString(36).slice(2, 7)}`
    })));
  } catch (err: any) {
    console.error('Erreur assistant Gemini bq-cook:', err);
    toast.error(err.message || 'Erreur lors de la réponse de Gemini.');
    geminiMessages.value.push({ role: 'assistant', text: 'Je n’ai pas pu traiter cette demande. Tu peux réessayer.' });
  } finally {
    geminiLoading.value = false;
  }
};

const discardGeminiAction = (proposalId: string) => {
  pendingGeminiActions.value = pendingGeminiActions.value.filter(action => action.proposalId !== proposalId);
};

const applyGeminiAction = async (action: CookAssistantAction & { proposalId: string }) => {
  const data = action.data;
  const validIngredientIds = new Set(stockItems.value.map(item => item.id).filter(Boolean));
  const validRecipeIds = new Set(recipes.value.map(recipe => recipe.id).filter(Boolean));
  const checkedIds = (value: unknown) => Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string' && validIngredientIds.has(id)) : [];

  try {
    if (action.type === 'create_recipe' || action.type === 'update_recipe') {
      const target = action.type === 'update_recipe' ? recipes.value.find(recipe => recipe.id === action.targetId) : undefined;
      if (action.type === 'update_recipe' && !target) throw new Error('La recette ciblée est introuvable. Demande à Gemini de préparer une nouvelle proposition.');
      const ingredients = checkedIds(data.ingredients);
      if (Array.isArray(data.ingredients) && ingredients.length !== data.ingredients.length) throw new Error('La proposition référence un ingrédient absent du stock.');
      const recipeData = {
        nom: String(data.nom || '').trim(), ingredients,
        temps_de_preparation: Math.max(0, Number(data.temps_de_preparation) || 0),
        temps_de_cuisson: Math.max(0, Number(data.temps_de_cuisson) || 0)
      };
      if (!recipeData.nom) throw new Error('Le nom de la recette est obligatoire.');
      if (target?.id) await db.records.update(target.id, { data: { ...target.data, ...recipeData }, updatedAt: Date.now() });
      else {
        const now = Date.now();
        await db.records.add({ id: `rec-${generateId()}`, collectionId: RECIPES_COL_ID, data: recipeData, createdAt: now, updatedAt: now });
      }
    } else if (action.type === 'create_ingredient' || action.type === 'update_ingredient') {
      const target = action.type === 'update_ingredient' ? stockItems.value.find(item => item.id === action.targetId) : undefined;
      if (action.type === 'update_ingredient' && !target) throw new Error('L’ingrédient ciblé est introuvable.');
      const ingredientData = {
        nom: String(data.nom || '').trim(), categorie: String(data.categorie || 'Épicerie Salée'),
        unite: String(data.unite || 'unité'), quantite: Math.max(0, Number(data.quantite) || 0),
        seuil_d_alerte: Math.max(0, Number(data.seuil_d_alerte) || 0)
      };
      if (!ingredientData.nom) throw new Error('Le nom de l’ingrédient est obligatoire.');
      if (target?.id) await db.records.update(target.id, { data: { ...target.data, ...ingredientData }, updatedAt: Date.now() });
      else {
        const now = Date.now();
        await db.records.add({ id: `rec-${generateId()}`, collectionId: STOCK_COL_ID, data: { ...ingredientData, date_de_peremption: '' }, createdAt: now, updatedAt: now });
      }
    } else {
      const target = action.type === 'update_meal' ? planningList.value.find(meal => meal.id === action.targetId) : undefined;
      if (action.type === 'update_meal' && !target) throw new Error('Le repas ciblé est introuvable.');
      const date = String(data.date || '');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('La date du repas est invalide.');
      const moment = ['Midi', 'Soir', 'Autre'].includes(String(data.moment)) ? String(data.moment) : 'Midi';
      const statut = ['Prévu', 'Préparé', 'Consommé'].includes(String(data.statut)) ? String(data.statut) : 'Prévu';
      const recipeId = validRecipeIds.has(String(data.recetteId || '')) ? String(data.recetteId) : '';
      const selectedRecipe = recipes.value.find(recipe => recipe.id === recipeId);
      const title = String(data.titre || selectedRecipe?.data.nom || '').trim();
      if (!title) throw new Error('Le titre du repas est obligatoire.');
      const ingredients = checkedIds(data.ingredients);
      if (Array.isArray(data.ingredients) && ingredients.length !== data.ingredients.length) throw new Error('La proposition référence un ingrédient absent du stock.');
      const mealData = {
        date, moment, statut, repas: recipeId, titre: title,
        convives: Math.max(1, Math.round(Number(data.convives) || 1)),
        ingredients_consommes: ingredients, commentaire: String(data.commentaire || '')
      };
      if (target?.id) {
        await db.records.update(target.id, { data: { ...target.data, ...mealData }, updatedAt: Date.now() });
        const updated = await db.records.get(target.id);
        if (updated && (statut === 'Préparé' || statut === 'Consommé')) await runStockAutomations(updated, false);
      } else {
        const now = Date.now();
        const record: RecordEntry = { id: `rec-${generateId()}`, collectionId: PLANNING_COL_ID, data: { ...mealData, stock_decremente: false }, createdAt: now, updatedAt: now };
        await db.records.add(record);
        if (statut === 'Préparé' || statut === 'Consommé') await runStockAutomations(record, true);
      }
    }
    pendingGeminiActions.value = pendingGeminiActions.value.filter(item => item.proposalId !== action.proposalId);
    geminiMessages.value.push({ role: 'assistant', text: `Proposition validée et appliquée : ${action.summary}` });
    await loadData();
    toast.success('Modification appliquée.');
  } catch (err: any) {
    console.error('Erreur application action Gemini:', err);
    toast.error(err.message || 'Impossible d’appliquer cette proposition.');
  }
};
const getMealFeasibility = (rec: RecordEntry): 'disponible' | 'partiel' | 'rupture' | 'N/A' => {
  if (rec.data.statut === 'Consommé' || rec.data.stock_decremente) {
    return 'N/A';
  }

  const ingredients = rec.data.ingredients_consommes || [];
  const convives = Number(rec.data.convives) || 1;

  if (ingredients.length === 0) return 'N/A';

  let sufficientCount = 0;

  for (const ingId of ingredients) {
    const stockItem = stockItems.value.find(item => item.id === ingId);
    if (stockItem) {
      const currentStock = Number(stockItem.data.quantite) || 0;
      const portionStd = Number(stockItem.data.quantite_standard_portion) || 1;
      const requiredQty = convives * portionStd;

      if (currentStock >= requiredQty) {
        sufficientCount++;
      }
    }
  }

  if (sufficientCount === ingredients.length) return 'disponible';
  if (sufficientCount > 0) return 'partiel';
  return 'rupture';
};
</script>

<template>
  <div class="planning-view">
    <div class="view-header-row">
      <div class="title-sub">
        <h2>Planning de repas</h2>
        <p class="desc">Planifie tes repas, gère tes restes et suis la disponibilité de tes stocks</p>
      </div>
      <div class="flex-row align-center gap-2">

        <button @click="openAddModal" class="btn btn-primary btn-sm">
          <Plus class="btn-icon" /> Planifier un repas
        </button>
      </div>
    </div>

    <!-- Navigation Sub-Tabs -->
    <div class="sub-tabs-row flex-row gap-2">
      <button 
        class="sub-tab-btn" 
        :class="{ active: activeTab === 'upcoming' }"
        @click="activeTab = 'upcoming'"
      >
        <Calendar :size="15" />
        À venir ({{ upcomingMeals.length }})
      </button>
      <button 
        class="sub-tab-btn" 
        :class="{ active: activeTab === 'consumed' }"
        @click="activeTab = 'consumed'"
      >
        <UtensilsCrossed :size="15" />
        Consommés ({{ consumedMeals.length }})
      </button>
      <button 
        class="sub-tab-btn" 
        :class="{ active: activeTab === 'all' }"
        @click="activeTab = 'all'"
      >
        Tous ({{ planningList.length }})
      </button>
    </div>

    <!-- Planning List -->
    <div class="planning-list">
      <div v-if="displayedMeals.length === 0" class="empty-state text-center card glass">
        <Calendar class="empty-icon" />
        <p v-if="activeTab === 'upcoming'">Aucun repas prévu ou préparé à venir. Programme tes prochains repas !</p>
        <p v-else-if="activeTab === 'consumed'">Aucun repas consommé pour le moment.</p>
        <p v-else>Rien dans ton planning. Programme tes repas de la semaine !</p>
      </div>

      <div 
        v-else 
        v-for="rec in displayedMeals" 
        :key="rec.id" 
        class="card glass planning-card"
      >
        <div class="planning-card-header">
          <div class="date-badge">
            <span class="day-num">{{ formatToFrenchDate(rec.data.date) }}</span>
            <span class="moment-label" :class="rec.data.moment?.toLowerCase()">{{ rec.data.moment }}</span>
          </div>

          <div class="meal-info">
            <div class="flex-row align-center gap-2">
              <h3>{{ getMealTitle(rec) }}</h3>
              <span v-if="rec.data.is_reste" class="badge badge-warning text-xs font-bold">Reste</span>
            </div>
            <p v-if="rec.data.commentaire" class="commentaire-text">"{{ rec.data.commentaire }}"</p>
            <div class="meal-meta">
              <span><User class="meta-icon" /> {{ rec.data.convives || 1 }} part{{ (rec.data.convives || 1) > 1 ? 's' : '' }}</span>
              <span>•</span>
              <span class="status-indicator" :class="rec.data.statut?.toLowerCase()">{{ rec.data.statut }}</span>
            </div>
          </div>

          <!-- Feasibility Badge (for upcoming un-decremented meals) -->
          <div class="feasibility-section">
            <span v-if="rec.data.statut === 'Préparé'" class="feasibility-badge true flex-row align-center gap-1">
              <Check :size="12" /> Déjà cuisiné
            </span>
            <span v-else-if="getMealFeasibility(rec) === 'disponible'" class="feasibility-badge true flex-row align-center gap-1">
              <Check :size="12" /> Stock Suffisant
            </span>
          </div>

          <!-- Actions -->
          <div class="planning-actions flex-row align-center gap-1">
            <!-- Consommer (sur Prévu ou Préparé) -->
            <button 
              v-if="rec.data.statut !== 'Consommé'" 
              @click="openConsumeModal(rec)" 
              class="btn btn-secondary btn-xs flex-row align-center gap-1"
              title="Consommer ce repas (gérer les restes si besoin)"
            >
              <Play :size="12" /> Consommer
            </button>

            <!-- Ajouter à Google Agenda (sur repas prévus / préparés) -->
            <button 
              v-if="rec.data.statut !== 'Consommé'" 
              @click="handleAddToCalendar(rec)" 
              class="action-btn"
              title="Ajouter à Google Agenda"
            >
              <Calendar :size="14" />
            </button>

            <!-- Dupliquer (disponible pour tout repas, notamment les repas consommés) -->
            <button 
              @click="openDuplicateModal(rec)" 
              class="action-btn duplicate"
              title="Dupliquer ce repas"
            >
              <Copy :size="14" />
            </button>

            <!-- Modifier -->
            <button 
              @click="openEditModal(rec)" 
              class="action-btn edit"
              title="Modifier le repas"
            >
              <Edit2 :size="14" />
            </button>

            <!-- Supprimer -->
            <button 
              @click="handleDeletePlanning(rec.id!)" 
              class="action-btn delete" 
              title="Supprimer du planning"
            >
              <Trash2 :size="14" />
            </button>
          </div>
        </div>

        <!-- Missing Ingredients Alert List -->
        <div v-if="getMissingIngredients(rec).length > 0" class="missing-ingredients-box mt-3 border-top pt-2">
          <div class="flex-row align-center gap-2 mb-1">
            <span class="text-xs font-bold text-danger flex-row align-center gap-1">
              <AlertTriangle :size="13" /> Ingrédients manquants en stock :
            </span>
          </div>
          <div class="missing-chips-flex">
            <span 
              v-for="ing in getMissingIngredients(rec)" 
              :key="ing.id" 
              class="missing-ingredient-chip"
            >
              <strong>{{ ing.nom }}</strong> (Dispo: {{ ing.disponible }} / Requis: {{ ing.requis }} {{ ing.unite }})
            </span>
          </div>
        </div>
      </div>
    </div>

    <!-- Consume Modal with Leftovers Management -->
    <Teleport to="body">
      <Transition name="modal">
        <div v-if="showConsumeModal && mealToConsume" class="modal-overlay" @click.self="showConsumeModal = false">
          <div class="modal-card card glass fade-in">
            <div class="modal-header">
              <h2>Consommer le repas</h2>
              <button @click="showConsumeModal = false" class="btn-close-modal"><X /></button>
            </div>
            
            <div class="modal-body text-left">
              <div class="consume-summary-box mb-3">
                <div class="form-group mb-2">
                  <label for="consumeTitre" class="text-xs text-sub font-bold">Titre du repas (personnalisable)</label>
                  <input 
                    id="consumeTitre" 
                    v-model="consumeForm.titre" 
                    type="text" 
                    class="form-control font-bold" 
                    placeholder="Ex: Carbonara maison" 
                  />
                </div>
                <p class="text-sub text-xs">
                  Prévu le {{ formatToFrenchDate(mealToConsume.data.date) }} • {{ mealToConsume.data.moment }} 
                  ({{ mealToConsume.data.convives || 1 }} part{{ (mealToConsume.data.convives || 1) > 1 ? 's' : '' }} au total)
                </p>
              </div>

              <div class="form-group">
                <label for="consumedPartsInput">Nombre de parts consommées à ce repas</label>
                <div class="consumed-parts-control mt-1">
                  <div class="parts-stepper">
                    <button type="button" class="btn btn-secondary btn-sm" aria-label="Retirer une part consommée" :disabled="Number(consumedPartsInput) <= 1" @click="adjustConsumedParts(-1)">−</button>
                    <input
                      id="consumedPartsInput"
                      v-model="consumedPartsInput"
                      type="number"
                      class="form-control"
                      min="1"
                      :max="mealToConsume.data.convives || 1"
                      @input="onConsumedPartsInput"
                    />
                    <button type="button" class="btn btn-secondary btn-sm" aria-label="Ajouter une part consommée" :disabled="Number(consumedPartsInput) >= (Number(mealToConsume.data.convives) || 1)" @click="adjustConsumedParts(1)">+</button>
                  </div>
                  <span class="text-sub text-xs parts-help">
                    sur {{ mealToConsume.data.convives || 1 }} part{{ (mealToConsume.data.convives || 1) > 1 ? 's' : '' }} préparée(s)
                  </span>
                </div>
              </div>

              <!-- Leftovers Box -->
              <div v-if="consumeForm.hasLeftovers && consumeForm.leftoverParts > 0" class="leftover-box mt-3 p-3">
                <div class="flex-row align-center gap-2 mb-2">
                  <span class="badge badge-warning font-bold text-xs">
                    Il reste {{ consumeForm.leftoverParts }} part{{ consumeForm.leftoverParts > 1 ? 's' : '' }}
                  </span>
                </div>

                <label class="checkbox-container export-item mb-2">
                  <input type="checkbox" v-model="consumeForm.hasLeftovers" />
                  <span class="checkmark"></span>
                  <span class="label-text font-bold text-sm">
                    Ajouter les {{ consumeForm.leftoverParts }} part(s) restante(s) au statut "Préparé"
                  </span>
                </label>

                <div v-if="consumeForm.hasLeftovers" class="leftover-details mt-2">
                  <div class="form-row">
                    <div class="form-group flex-1">
                      <label for="leftoverDate">Date du reste</label>
                      <input id="leftoverDate" v-model="consumeForm.leftoverDate" type="date" class="form-control" />
                    </div>
                    <div class="form-group flex-1 ml-3">
                      <label for="leftoverMoment">Moment</label>
                      <select id="leftoverMoment" v-model="consumeForm.leftoverMoment" class="form-control">
                        <option value="Midi">Midi</option>
                        <option value="Soir">Soir</option>
                        <option value="Autre">Autre</option>
                      </select>
                    </div>
                  </div>

                  <div class="form-group mt-2">
                    <label for="leftoverComment">Note pour les restes</label>
                    <input id="leftoverComment" v-model="consumeForm.leftoverComment" type="text" class="form-control" />
                  </div>
                  <p class="field-tip mt-1 text-xs text-sub">
                    💡 Le plat restant sera enregistré avec le statut <strong>Préparé</strong>. Les ingrédients bruts ne seront pas décomptés une seconde fois.
                  </p>
                </div>
              </div>
            </div>

            <div class="modal-footer">
              <button @click="showConsumeModal = false" class="btn btn-secondary">Annuler</button>
              <button @click="handleConfirmConsume" class="btn btn-primary">
                Valider la consommation
              </button>
            </div>
          </div>
        </div>
      </Transition>
    </Teleport>

    <!-- Add / Edit Planning Modal -->
    <Teleport to="body">
      <Transition name="modal">
        <div v-if="showAddModal" class="modal-overlay" @click.self="showAddModal = false">
          <div class="modal-card card glass fade-in">
            <div class="modal-header">
              <h2>{{ editingPlanningId ? 'Modifier le repas' : 'Planifier un repas' }}</h2>
              <button @click="showAddModal = false" class="btn-close-modal"><X /></button>
            </div>
            <div class="modal-body text-left">
              <div class="form-row">
                <div class="form-group flex-1">
                  <label for="planDate">Date du repas</label>
                  <input id="planDate" v-model="formDate" type="date" class="form-control" />
                </div>
                <div class="form-group flex-1 ml-3">
                  <label for="planMoment">Moment</label>
                  <select id="planMoment" v-model="formMoment" class="form-control">
                    <option value="Midi">Midi</option>
                    <option value="Soir">Soir</option>
                    <option value="Autre">Autre</option>
                  </select>
                </div>
              </div>

              <div class="form-row mt-3">
                <div class="form-group flex-1">
                  <label for="planRepas">Modèle de recette (optionnel)</label>
                  <select id="planRepas" v-model="formRepasId" @change="onRepasChange" class="form-control">
                    <option value="">-- Sans modèle / Recette personnalisée --</option>
                    <option v-for="r in recipes" :key="r.id" :value="r.id">
                      {{ r.data.nom }}
                    </option>
                  </select>
                </div>
                <div class="form-group flex-1 ml-3 col-convives">
                  <label for="planConvives">Parts</label>
                  <input id="planConvives" v-model.number="formConvives" @input="onConvivesChange" type="number" class="form-control" min="1" />
                </div>
              </div>

              <!-- Custom Title for this meal instance -->
              <div class="form-group mt-3">
                <label for="planTitre">Titre du repas *</label>
                <input 
                  id="planTitre" 
                  v-model="formTitre" 
                  type="text" 
                  class="form-control font-bold" 
                  placeholder="Ex: Pâtes carbonara sans crème" 
                />
                <p class="field-tip text-xs text-sub mt-1">
                  Les recettes servent de templates personnalisables : tu peux adapter le titre et les ingrédients ci-dessous.
                </p>
              </div>

              <!-- Statut selector (Prévu, Préparé, Consommé) -->
              <div class="form-group mt-3">
                <label for="planStatut">Statut du repas</label>
                <select id="planStatut" v-model="formStatut" class="form-control">
                  <option value="Prévu">Prévu</option>
                  <option value="Préparé">Préparé (déjà cuisiné)</option>
                  <option value="Consommé">Consommé</option>
                </select>
                <p class="field-tip text-xs text-sub mt-1" v-if="formStatut === 'Préparé'">
                  Sélectionner "Préparé" décompte immédiatement les stocks d'ingrédients bruts.
                </p>
              </div>

              <!-- Custom Ingredients selector for this meal instance with quantities -->
              <div class="form-group mt-3" v-if="formRepasId || formTitre">
                <label>Ingrédients & quantités totales pour {{ formConvives }} part{{ formConvives > 1 ? 's' : '' }}</label>
                <p class="field-tip">Les quantités totales sont pré-calculées selon les parts. Ajuste les quantités totales si besoin :</p>
                <input v-model="ingredientSearch" type="search" class="form-control mb-2" placeholder="Rechercher un ingrédient…" />
                <div class="ingredients-selection-list">
                  <div v-for="item in filteredFoodStockItems" :key="item.id" class="ingredient-select-row flex-row justify-between align-center p-2 mb-1 border-bottom">
                    <label class="checkbox-container export-item mb-0 flex-1">
                      <input type="checkbox" :value="item.id" v-model="formIngredients" @change="onPlanningIngredientCheckChanged(item.id!)" />
                      <span class="checkmark"></span>
                      <span class="label-text">
                        <strong>{{ item.data.nom }}</strong>
                        <span class="text-sub text-xs block">
                          (En stock : {{ item.data.quantite || 0 }} {{ item.data.unite || 'unité' }})
                        </span>
                      </span>
                    </label>
                    <div v-if="formIngredients.includes(item.id!)" class="ingredient-qty-input flex-row align-center gap-1">
                      <span class="text-xs text-sub">Total :</span>
                      <input 
                        type="number" 
                        step="any" 
                        min="0" 
                        v-model.number="formIngredientQuantities[item.id!]" 
                        class="form-control input-xs font-bold"
                        style="width: 75px;" 
                      />
                      <span class="text-xs text-muted">{{ item.data.unite || 'portion' }}</span>
                    </div>
                  </div>
                  <p v-if="filteredFoodStockItems.length === 0" class="field-tip text-sub">
                    {{ ingredientSearch ? 'Aucun ingrédient ne correspond à cette recherche.' : 'Aucun ingrédient alimentaire en stock disponible.' }}
                  </p>
                </div>
              </div>

              <div class="form-group mt-3">
                <label for="planComment">Commentaire</label>
                <input id="planComment" v-model="formCommentaire" type="text" class="form-control" placeholder="Ex: Anniversaire, repas léger, etc." />
              </div>
            </div>
            <div class="modal-footer">
              <button @click="showAddModal = false" class="btn btn-secondary">Annuler</button>
              <button @click="handleSavePlanning" class="btn btn-primary">
                {{ editingPlanningId ? 'Enregistrer les modifications' : 'Ajouter au planning' }}
              </button>
            </div>
          </div>
        </div>
      </Transition>
    </Teleport>

    <!-- Gemini AI Culinary Suggestions Modal -->
    <Teleport to="body">
      <Transition name="modal">
        <div v-if="showGeminiModal" class="modal-overlay" @click.self="showGeminiModal = false">
          <div class="modal-card card glass fade-in gemini-ideas-modal">
            <div class="modal-header">
              <div class="flex-row align-center gap-2">
                <Sparkles class="text-primary" :size="20" />
                <h2>Assistant Gemini</h2>
              </div>
              <button @click="showGeminiModal = false" class="btn-close-modal"><X /></button>
            </div>

            <div class="modal-body text-left">
              <p class="text-sub text-xs mb-3">
                Suggestions intelligentes basées sur tes <strong>produits fréquemment achetés</strong>, tes <strong>repas réguliers</strong>, tes <strong>recettes oubliées</strong> et tes <strong>stocks actuels</strong>.
              </p>

              <div class="quick-pills-row flex-row flex-wrap gap-1 mb-3">
                <button v-for="pill in geminiPills" :key="pill" @click="sendGeminiMessage(pill)" class="pill-btn" :disabled="geminiLoading">{{ pill }}</button>
              </div>

              <div v-if="geminiMessages.length" class="cook-assistant-thread mb-3">
                <div v-for="(message, index) in geminiMessages" :key="index" class="cook-assistant-message" :class="message.role">
                  <strong>{{ message.role === 'user' ? 'Toi' : 'Assistant Gemini' }}</strong>
                  <p>{{ message.text }}</p>
                </div>
              </div>

              <div v-if="pendingGeminiActions.length" class="flex-col gap-3 mb-3">
                <article v-for="action in pendingGeminiActions" :key="action.proposalId" class="card glass p-3 cook-action-proposal">
                  <h3 class="font-bold">Proposition à valider</h3>
                  <p class="text-sm text-sub">{{ action.summary }}</p>
                  <details class="mt-2">
                    <summary class="text-xs text-sub cursor-pointer">Vérifier les données proposées</summary>
                    <pre class="cook-action-data">{{ JSON.stringify(action.data, null, 2) }}</pre>
                  </details>
                  <div class="flex-row gap-2 mt-3">
                    <button @click="applyGeminiAction(action)" class="btn btn-primary btn-sm">Valider et appliquer</button>
                    <button @click="discardGeminiAction(action.proposalId)" class="btn btn-secondary btn-sm">Refuser</button>
                  </div>
                </article>
              </div>

              <div v-if="geminiLoading" class="text-center py-4">
                <div class="mini-spinner mb-2"></div>
                <p class="text-sub text-sm">Gemini prépare sa réponse...</p>
              </div>

              <div class="form-group">
                <label for="cookGeminiPrompt">Ton message</label>
                <textarea id="cookGeminiPrompt" v-model="geminiPrompt" rows="3" class="form-control" placeholder="Demande une idée, un conseil ou une modification de tes données…" :disabled="geminiLoading" @keydown.ctrl.enter="sendGeminiMessage()"></textarea>
                <button @click="sendGeminiMessage()" class="btn btn-primary flex-row align-center gap-1 mt-2" :disabled="geminiLoading || !geminiPrompt.trim()">
                  <Send :size="14" /> Envoyer
                </button>
              </div>
            </div>

            <div class="modal-footer">
              <button @click="showGeminiModal = false" class="btn btn-secondary">Fermer</button>
            </div>
          </div>
        </div>
      </Transition>
    </Teleport>
  </div>
</template>

<style lang="scss" scoped>
.cook-assistant-thread {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  max-height: 38vh;
  overflow-y: auto;
}

.cook-assistant-message {
  padding: 0.75rem 1rem;
  border: 1px solid var(--border-color);
  border-radius: var(--radius-md);
  background: color-mix(in srgb, var(--color-white) 3%, transparent);

  &.user {
    margin-left: 1.5rem;
    border-color: color-mix(in srgb, var(--color-primary) 25%, transparent);
  }

  &.assistant {
    margin-right: 1.5rem;
    border-color: color-mix(in srgb, var(--color-secondary) 25%, transparent);
  }

  p { margin: 0.25rem 0 0; white-space: pre-line; }
}

.cook-action-data {
  max-width: 100%;
  overflow-x: auto;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  font-size: 0.75rem;
  color: var(--text-sub);
}

.planning-view {
  display: flex;
  flex-direction: column;
  gap: 1.5rem;
}

.sub-tabs-row {
  display: flex;
  overflow-x: auto;
}

.sub-tab-btn {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.5rem 1rem;
  border-radius: var(--radius-md, 8px);
  background: color-mix(in srgb, var(--color-border) 40%, transparent);
  border: 1px solid var(--color-border);
  font-size: 0.85rem;
  font-weight: 700;
  color: var(--text-muted);
  cursor: pointer;
  white-space: nowrap;
  transition: all 0.2s ease;

  &:hover {
    color: var(--text-primary);
  }

  &.active {
    background: var(--color-primary);
    color: var(--color-primary-contrast, #fff);
    border-color: var(--color-primary);
  }
}

.planning-list {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.planning-card {
  padding: 1.25rem;
}

.planning-card-header {
  display: grid;
  grid-template-columns: 130px 1fr auto auto;
  align-items: center;
  gap: 1.25rem;
  text-align: left;
}

.date-badge {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  
  .day-num {
    font-size: 0.95rem;
    font-weight: 700;
    color: var(--text-primary);
  }
  
  .moment-label {
    align-self: flex-start;
    font-size: 0.75rem;
    font-weight: 800;
    text-transform: uppercase;
    padding: 0.15rem 0.5rem;
    border-radius: 999px;
    border: 1px solid transparent;
    
    &.midi {
      background-color: color-mix(in srgb, var(--color-warning) 15%, transparent);
      color: var(--color-warning);
      border-color: color-mix(in srgb, var(--color-warning) 20%, transparent);
    }
    
    &.soir {
      background-color: color-mix(in srgb, var(--color-info) 15%, transparent);
      color: var(--color-info);
      border-color: color-mix(in srgb, var(--color-info) 20%, transparent);
    }
    
    &.autre {
      background-color: color-mix(in srgb, var(--color-purple, #8a2be2) 15%, transparent);
      color: var(--color-purple, #8a2be2);
      border-color: color-mix(in srgb, var(--color-purple, #8a2be2) 20%, transparent);
    }
  }
}

.meal-info {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  
  h3 {
    font-size: 1.2rem;
    font-weight: 800;
    margin: 0;
    color: var(--text-primary);
  }
  
  .commentaire-text {
    font-size: 0.85rem;
    font-style: italic;
    color: var(--text-muted);
    margin: 0;
  }
}

.meal-meta {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  font-size: 0.85rem;
  color: var(--text-sub);
  
  .meta-icon {
    width: 14px;
    height: 14px;
    vertical-align: text-top;
  }
  
  .status-indicator {
    font-weight: 700;
    
    &.prévu {
      color: var(--text-sub);
    }
    
    &.consommé {
      color: var(--color-success);
    }
    
    &.préparé {
      color: var(--color-info);
    }
  }
}

.feasibility-section {
  display: flex;
  justify-content: center;
}

.feasibility-badge {
  font-size: 0.85rem;
  font-weight: 700;
  padding: 0.4rem 0.85rem;
  border-radius: var(--radius-sm);
  border: 1px solid transparent;
  
  &.true {
    background-color: color-mix(in srgb, var(--color-success) 15%, transparent);
    color: var(--color-success);
    border-color: color-mix(in srgb, var(--color-success) 20%, transparent);
  }
  
  &.warning {
    background-color: color-mix(in srgb, var(--color-warning) 15%, transparent);
    color: var(--color-warning);
    border-color: color-mix(in srgb, var(--color-warning) 20%, transparent);
  }
  
  &.false {
    background-color: color-mix(in srgb, var(--color-danger) 15%, transparent);
    color: var(--color-danger);
    border-color: color-mix(in srgb, var(--color-danger) 20%, transparent);
  }
}

.col-convives {
  max-width: 130px;
}

.consumed-parts-control {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.35rem 0.6rem;
}

.parts-stepper {
  display: flex;
  align-items: center;
  gap: 0.3rem;
  flex: 0 0 auto;

  .btn {
    width: 30px;
    min-width: 30px;
    height: 34px;
    padding: 0;
    justify-content: center;
  }

  input {
    width: 3.5rem;
    min-width: 3.5rem;
    max-width: 3.5rem;
    flex: 0 0 3.5rem;
    box-sizing: border-box;
    padding-left: 0.25rem;
    padding-right: 0.25rem;
    text-align: center;
  }
}

.parts-help { flex: 1 1 100%; }

.planning-actions {
  display: flex;
  gap: 0.5rem;
  justify-content: flex-end;
}

.ingredients-selection-list {
  border: 1px solid var(--border-color);
  border-radius: var(--radius-md);
  background-color: color-mix(in srgb, var(--color-black, #000) 15%, transparent);
  max-height: 200px;
  overflow-y: auto;
  padding: 0.5rem;
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}

.consume-summary-box {
  background-color: color-mix(in srgb, var(--color-primary) 8%, transparent);
  border: 1px solid color-mix(in srgb, var(--color-primary) 20%, transparent);
  border-radius: var(--radius-sm, 6px);
  padding: 0.75rem 1rem;
}

.leftover-box {
  background-color: color-mix(in srgb, var(--color-warning) 8%, transparent);
  border: 1px solid color-mix(in srgb, var(--color-warning) 25%, transparent);
  border-radius: var(--radius-sm, 6px);
}

.missing-ingredients-box {
  background-color: color-mix(in srgb, var(--color-danger) 4%, transparent);
  border-radius: var(--radius-sm);
  padding: 0.6rem 0.85rem;
}

.missing-chips-flex {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.missing-ingredient-chip {
  font-size: 0.75rem;
  background-color: color-mix(in srgb, var(--color-danger) 12%, transparent);
  border: 1px solid color-mix(in srgb, var(--color-danger) 30%, transparent);
  color: var(--color-danger);
  padding: 0.2rem 0.6rem;
  border-radius: 999px;
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
}

.form-row {
  display: flex;
}
.flex-1 {
  flex: 1;
}
.ml-3 {
  margin-left: 0.75rem;
}

@media (max-width: 992px) {
  .planning-card-header {
    grid-template-columns: 1fr 1fr;
    gap: 1rem;
  }
  .feasibility-section {
    justify-content: flex-start;
  }
  .planning-actions {
    justify-content: flex-start;
  }
}

@media (max-width: 576px) {
  .planning-card-header {
    grid-template-columns: 1fr;
    gap: 1rem;
  }
}

.gemini-ideas-modal {
  max-width: 650px;
  width: 95%;
  max-height: 85vh;
  overflow-y: auto;
}

.quick-pills-row {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.pill-btn {
  background: color-mix(in srgb, var(--color-white) 6%, transparent);
  border: 1px solid color-mix(in srgb, var(--color-white) 12%, transparent);
  border-radius: 999px;
  padding: 0.35rem 0.75rem;
  font-size: 0.75rem;
  font-weight: 600;
  color: var(--text-primary);
  cursor: pointer;
  transition: all 0.2s ease;

  &:hover:not(:disabled) {
    background: color-mix(in srgb, var(--color-primary) 15%, transparent);
    border-color: var(--color-primary);
    color: var(--color-primary);
  }

  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
}

.gemini-commentary {
  background: color-mix(in srgb, var(--color-secondary) 8%, transparent);
  border: 1px solid color-mix(in srgb, var(--color-secondary) 25%, transparent);
  border-radius: var(--radius-md, 8px);
}

.suggestion-item {
  border: 1px solid color-mix(in srgb, var(--color-white) 10%, transparent);
  border-radius: var(--radius-md, 8px);
}
</style>
