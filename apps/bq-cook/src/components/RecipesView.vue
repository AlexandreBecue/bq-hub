<script setup lang="ts">
import { ref, computed, onMounted } from 'vue';
import { db, generateId, type RecordEntry } from '../db';
import { RECIPES_COL_ID, PLANNING_COL_ID, getRecipeRecords, getStockRecords, runStockAutomations } from '../db/queries';
import { Plus, Trash2, Clock, BookOpen, Utensils, X, Check, Edit2, Play, Copy } from '@lucide/vue';
import { useToast } from '@bq/theme/useToast';
import { duplicateRecord } from '@bq/theme/duplicateRecord';

const toast = useToast();

const recipes = ref<RecordEntry[]>([]);
const stockItems = ref<RecordEntry[]>([]);
const showAddModal = ref(false);
const editingRecipeId = ref<string | null>(null);
const activeRecipe = ref<RecordEntry | null>(null);

// Form States
const formName = ref('');
const formPrepTime = ref<number | undefined>(15);
const formCookTime = ref<number | undefined>(20);
const formIngredients = ref<string[]>([]);
const formIngredientQuantities = ref<Record<string, number>>({});
const ingredientSearch = ref('');
const consumeIngredientSearch = ref('');

// Consume / Plan Recipe Modal States
const showConsumeRecipeModal = ref(false);
const recipeToConsume = ref<RecordEntry | null>(null);
const consumeTitre = ref('');
const consumeIngredients = ref<string[]>([]);
const consumeIngredientQuantities = ref<Record<string, number>>({});
const consumeDate = ref(new Date().toISOString().split('T')[0]);
const consumeMoment = ref<'Midi' | 'Soir' | 'Autre'>('Midi');
const consumeStatut = ref<'Consommé' | 'Préparé' | 'Prévu'>('Consommé');
const consumeConvives = ref(1);
const consumeCommentaire = ref('');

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
const searchedFoodStockItems = computed(() => foodStockItems.value.filter(item => String(item.data.nom || '').toLocaleLowerCase().includes(ingredientSearch.value.toLocaleLowerCase().trim())));
const searchedConsumeStockItems = computed(() => stockItems.value.filter(item => !isNonFoodCategory(item.data.categorie) && String(item.data.nom || '').toLocaleLowerCase().includes(consumeIngredientSearch.value.toLocaleLowerCase().trim())));

const loadData = async () => {
  recipes.value = await getRecipeRecords();
  stockItems.value = await getStockRecords();
};

onMounted(() => {
  loadData();
});

const openAddModal = () => {
  editingRecipeId.value = null;
  formName.value = '';
  formPrepTime.value = 15;
  formCookTime.value = 20;
  formIngredients.value = [];
  formIngredientQuantities.value = {};
  showAddModal.value = true;
};

const openEditModal = (rec: RecordEntry) => {
  editingRecipeId.value = rec.id || null;
  formName.value = rec.data.nom || '';
  formPrepTime.value = rec.data.temps_de_preparation ?? 15;
  formCookTime.value = rec.data.temps_de_cuisson ?? 20;
  formIngredients.value = [...(rec.data.ingredients || [])];
  formIngredientQuantities.value = { ...(rec.data.ingredients_quantites || {}) };

  // Ensure all ingredients have a quantity
  formIngredients.value.forEach(id => {
    if (formIngredientQuantities.value[id] === undefined) {
      const stock = stockItems.value.find(s => s.id === id);
      formIngredientQuantities.value[id] = Number(stock?.data.quantite_standard_portion) || 1;
    }
  });

  showAddModal.value = true;
};

const onIngredientCheckChanged = (id: string) => {
  if (formIngredients.value.includes(id)) {
    if (formIngredientQuantities.value[id] === undefined) {
      const stock = stockItems.value.find(s => s.id === id);
      formIngredientQuantities.value[id] = Number(stock?.data.quantite_standard_portion) || 1;
    }
  } else {
    delete formIngredientQuantities.value[id];
  }
};

const handleSaveRecipe = async () => {
  if (!formName.value.trim()) {
    toast.warning('Le nom de la recette est obligatoire.');
    return;
  }

  try {
    const data = {
      nom: formName.value.trim(),
      ingredients: [...formIngredients.value],
      ingredients_quantites: { ...formIngredientQuantities.value },
      temps_de_preparation: Number(formPrepTime.value) || 0,
      temps_de_cuisson: Number(formCookTime.value) || 0
    };

    if (editingRecipeId.value) {
      await db.records.update(editingRecipeId.value, {
        data,
        updatedAt: Date.now()
      });
      toast.success('Recette mise à jour !');
    } else {
      const record: RecordEntry = {
        id: `rec-${generateId()}`,
        collectionId: RECIPES_COL_ID,
        data,
        createdAt: Date.now(),
        updatedAt: Date.now()
      };
      await db.records.add(record);
      toast.success('Recette ajoutée !');
    }

    showAddModal.value = false;
    await loadData();
  } catch (err) {
    console.error('Erreur lors de l\'enregistrement de la recette:', err);
    toast.error('Erreur lors de l\'enregistrement.');
  }
};

const handleDeleteRecipe = async (id: string) => {
    try {
      await db.records.update(id, { deletedAt: Date.now(), updatedAt: Date.now() });
      await loadData();
    } catch (err) {
      console.error('Erreur lors de la suppression:', err);
    }
};

const handleDuplicateRecipe = async (recipe: RecordEntry) => {
  await duplicateRecord(db, recipe, { nom: `${recipe.data.nom} (copie)` });
  await loadData();
  toast.success('Recette dupliquée.');
};

const recalculateConsumeQuantities = () => {
  const rQuantities = recipeToConsume.value?.data.ingredients_quantites || {};
  const conv = Math.max(1, Number(consumeConvives.value) || 1);
  const qObj: Record<string, number> = {};
  consumeIngredients.value.forEach(id => {
    const perPart = Number(rQuantities[id]) || 1;
    qObj[id] = Math.round(perPart * conv * 100) / 100;
  });
  consumeIngredientQuantities.value = qObj;
};

const updateConsumeConvives = (delta: number) => {
  consumeConvives.value = Math.max(1, Number(consumeConvives.value || 0) + delta);
  recalculateConsumeQuantities();
};

const openConsumeRecipeModal = (rec: RecordEntry) => {
  recipeToConsume.value = rec;
  consumeTitre.value = rec.data.nom || '';
  consumeIngredients.value = [...(rec.data.ingredients || [])];
  consumeDate.value = new Date().toISOString().split('T')[0];
  consumeMoment.value = 'Midi';
  consumeStatut.value = 'Consommé';
  consumeConvives.value = 1;
  consumeCommentaire.value = '';
  consumeIngredientSearch.value = '';
  recalculateConsumeQuantities();
  showConsumeRecipeModal.value = true;
};

const handleConfirmConsumeRecipe = async () => {
  if (!consumeTitre.value.trim()) {
    toast.warning('Le titre du repas est obligatoire.');
    return;
  }

  try {
    const record: RecordEntry = {
      id: `rec-${generateId()}`,
      collectionId: PLANNING_COL_ID,
      data: {
        date: consumeDate.value,
        moment: consumeMoment.value,
        statut: consumeStatut.value,
        repas: recipeToConsume.value?.id || '',
        titre: consumeTitre.value.trim(),
        convives: consumeConvives.value || 1,
        ingredients_consommes: [...consumeIngredients.value],
        quantites_consommees: { ...consumeIngredientQuantities.value },
        stock_decremente: false,
        commentaire: consumeCommentaire.value.trim()
      },
      createdAt: Date.now(),
      updatedAt: Date.now()
    };
    await db.records.add(record);

    if (consumeStatut.value === 'Préparé' || consumeStatut.value === 'Consommé') {
      await runStockAutomations(record, true);
    }

    toast.success(
      consumeStatut.value === 'Consommé'
        ? `Repas "${consumeTitre.value}" consommé ! Ingrédients décomptés du stock.`
        : (consumeStatut.value === 'Préparé'
            ? `Plat "${consumeTitre.value}" préparé et ajouté au planning !`
            : `Repas "${consumeTitre.value}" planifié !`)
    );

    showConsumeRecipeModal.value = false;
    recipeToConsume.value = null;
    activeRecipe.value = null;
  } catch (err) {
    console.error('Erreur consommation recette:', err);
    toast.error('Erreur lors de l\'enregistrement.');
  }
};

const getIngredientNames = (ingIds: string[]) => {
  if (!ingIds || ingIds.length === 0) return 'Aucun ingrédient spécifié';
  return ingIds
    .map(id => stockItems.value.find(item => item.id === id)?.data.nom || '')
    .filter(Boolean)
    .join(', ');
};
</script>

<template>
  <div class="recipes-view">
    <div class="view-header-row">
      <div class="title-sub">
        <h2>Mes recettes</h2>
        <p class="desc">Gère tes idées de repas habituels</p>
      </div>
      <button @click="openAddModal" class="btn btn-primary btn-sm">
        <Plus class="btn-icon" /> Ajouter une recette
      </button>
    </div>

    <!-- Recipes Grid -->
    <div class="recipes-grid">
      <div v-if="recipes.length === 0" class="empty-state text-center card glass">
        <BookOpen class="empty-icon" />
        <p>Aucune recette disponible. Ajoute ta première recette pour commencer !</p>
      </div>

      <div 
        v-else 
        v-for="rec in recipes" 
        :key="rec.id" 
        class="card glass hoverable recipe-card"
        @click="activeRecipe = rec"
      >
        <div class="recipe-card-header">
          <div class="recipe-icon-wrapper">
            <Utensils class="recipe-icon" />
          </div>
          <h3>{{ rec.data.nom }}</h3>
        </div>

        <div class="recipe-meta">
          <span class="meta-item"><Clock class="meta-icon" /> Prép : {{ rec.data.temps_de_preparation || 10 }}m</span>
          <span class="meta-item"><Clock class="meta-icon" /> Cuisson : {{ rec.data.temps_de_cuisson || 15 }}m</span>
        </div>

        <p class="ingredients-preview">
          <strong>Ingrédients :</strong> {{ getIngredientNames(rec.data.ingredients) }}
        </p>

        <div class="recipe-card-actions flex-row align-center gap-1" @click.stop>
          <button @click="openConsumeRecipeModal(rec)" class="btn btn-primary btn-xs flex-row align-center gap-1" title="Cuisiner ou consommer cette recette">
            <Play :size="12" /> Cuisiner
          </button>
          <button @click="openEditModal(rec)" class="action-btn edit" title="Modifier la recette">
            <Edit2 :size="14" />
          </button>
          <button @click="handleDuplicateRecipe(rec)" class="action-btn duplicate" title="Dupliquer la recette"><Copy :size="14" /></button>
          <button @click="handleDeleteRecipe(rec.id!)" class="action-btn delete" title="Supprimer la recette">
            <Trash2 :size="14" />
          </button>
        </div>
      </div>
    </div>

    <!-- Active Recipe Modal Dialog -->
    <Teleport to="body">
      <Transition name="modal">
        <div v-if="activeRecipe" class="modal-overlay" @click.self="activeRecipe = null">
          <div class="modal-card card glass fade-in">
            <div class="modal-header">
              <h2>{{ activeRecipe.data.nom }}</h2>
              <button @click="activeRecipe = null" class="btn-close-modal"><X /></button>
            </div>
            <div class="modal-body text-left">
              <div class="modal-meta-row">
                <div class="meta-badge"><Clock class="badge-icon" /> Préparation : {{ activeRecipe.data.temps_de_preparation || 10 }} min</div>
                <div class="meta-badge"><Clock class="badge-icon" /> Cuisson : {{ activeRecipe.data.temps_de_cuisson || 15 }} min</div>
              </div>

              <div class="modal-section mt-4">
                <h4>Ingrédients requis :</h4>
                <ul class="ingredients-list">
                  <li v-for="ingId in activeRecipe.data.ingredients" :key="ingId" class="ingredient-item-row">
                    <Check class="check-icon" />
                    <span>{{ stockItems.find(item => item.id === ingId)?.data.nom || 'Ingrédient inconnu' }}</span>
                  </li>
                  <li v-if="!activeRecipe.data.ingredients || activeRecipe.data.ingredients.length === 0" class="no-ingredients">
                    Aucun ingrédient configuré pour cette recette.
                  </li>
                </ul>
              </div>
            </div>
            <div class="modal-footer flex-row justify-between align-center">
              <button @click="openConsumeRecipeModal(activeRecipe)" class="btn btn-primary btn-sm flex-row align-center gap-1">
                <Play :size="14" /> Cuisiner ce plat
              </button>
              <button @click="activeRecipe = null" class="btn btn-secondary btn-sm">Fermer</button>
            </div>
          </div>
        </div>
      </Transition>
    </Teleport>

    <!-- Consume / Plan from Recipe Modal -->
    <Teleport to="body">
      <Transition name="modal">
        <div v-if="showConsumeRecipeModal && recipeToConsume" class="modal-overlay" @click.self="showConsumeRecipeModal = false">
          <div class="modal-card card glass fade-in">
            <div class="modal-header">
              <h2>Cuisiner / Consommer ce plat</h2>
              <button @click="showConsumeRecipeModal = false" class="btn-close-modal"><X /></button>
            </div>
            <div class="modal-body text-left">
              <p class="text-sub text-xs mb-3">
                Basé sur la recette <strong>{{ recipeToConsume.data.nom }}</strong>. Tu peux ajuster librement le titre et les ingrédients ci-dessous.
              </p>

              <!-- Custom Title -->
              <div class="form-group mb-3">
                <label for="consumeRecTitre">Titre du repas (personnalisable) *</label>
                <input 
                  id="consumeRecTitre" 
                  v-model="consumeTitre" 
                  type="text" 
                  class="form-control font-bold" 
                  placeholder="Ex: Pâtes carbonara sans crème" 
                />
              </div>

              <div class="form-row">
                <div class="form-group flex-1">
                  <label for="consumeRecDate">Date</label>
                  <input id="consumeRecDate" v-model="consumeDate" type="date" class="form-control" />
                </div>
                <div class="form-group flex-1 ml-3">
                  <label for="consumeRecMoment">Moment</label>
                  <select id="consumeRecMoment" v-model="consumeMoment" class="form-control">
                    <option value="Midi">Midi</option>
                    <option value="Soir">Soir</option>
                    <option value="Autre">Autre</option>
                  </select>
                </div>
              </div>

              <div class="form-row mt-3">
                <div class="form-group flex-1">
                  <label for="consumeRecStatut">Statut du repas</label>
                  <select id="consumeRecStatut" v-model="consumeStatut" class="form-control font-bold">
                    <option value="Consommé">Consommé (décompte du stock)</option>
                    <option value="Préparé">Préparé (déjà cuisiné)</option>
                    <option value="Prévu">Prévu (au planning)</option>
                  </select>
                </div>
                <div class="form-group flex-1 ml-3 col-convives">
                  <label for="consumeRecConvives">Parts</label>
                  <div class="quantity-control">
                    <button type="button" class="btn btn-secondary btn-sm" aria-label="Retirer une part" @click="updateConsumeConvives(-1)">−</button>
                    <input id="consumeRecConvives" v-model.number="consumeConvives" @input="recalculateConsumeQuantities" type="number" class="form-control" min="1" />
                    <button type="button" class="btn btn-secondary btn-sm" aria-label="Ajouter une part" @click="updateConsumeConvives(1)">+</button>
                  </div>
                </div>
              </div>

              <!-- Custom Ingredients selector with calculated & adjustable quantities -->
              <div class="form-group mt-3">
                <label>Ingrédients & quantités totales pour {{ consumeConvives }} part{{ consumeConvives > 1 ? 's' : '' }}</label>
                <p class="field-tip">Les quantités totales sont pré-calculées. Tu peux ajuster chaque quantité totale selon tes besoins réels :</p>
                <input v-model="consumeIngredientSearch" type="search" class="form-control mb-2" placeholder="Rechercher un ingrédient…" />
                <div class="ingredients-selection-list">
                  <div v-for="item in searchedConsumeStockItems" :key="item.id" class="ingredient-select-row flex-row justify-between align-center p-2 mb-1 border-bottom">
                    <label class="checkbox-container export-item mb-0 flex-1">
                      <input type="checkbox" :value="item.id" v-model="consumeIngredients" />
                      <span class="checkmark"></span>
                      <span class="label-text">
                        <strong>{{ item.data.nom }}</strong>
                        <span class="text-sub text-xs block">
                          (Reste : {{ item.data.quantite || 0 }} {{ item.data.unite || 'unité' }})
                        </span>
                      </span>
                    </label>
                    <div v-if="consumeIngredients.includes(item.id!)" class="ingredient-qty-input flex-row align-center gap-1">
                      <span class="text-xs text-sub">Total :</span>
                      <input 
                        type="number" 
                        step="any" 
                        min="0" 
                        v-model.number="consumeIngredientQuantities[item.id!]" 
                        class="form-control input-xs font-bold"
                        style="width: 75px;" 
                      />
                      <span class="text-xs text-muted">{{ item.data.unite || 'portion' }}</span>
                    </div>
                  </div>
                </div>
              </div>

              <div class="form-group mt-3">
                <label for="consumeRecComment">Commentaire (optionnel)</label>
                <input id="consumeRecComment" v-model="consumeCommentaire" type="text" class="form-control" placeholder="Ex: Avec restes de parmesan" />
              </div>
            </div>
            <div class="modal-footer">
              <button @click="showConsumeRecipeModal = false" class="btn btn-secondary">Annuler</button>
              <button @click="handleConfirmConsumeRecipe" class="btn btn-primary">
                Valider
              </button>
            </div>
          </div>
        </div>
      </Transition>
    </Teleport>

    <!-- Add / Edit Recipe Modal -->
    <Teleport to="body">
      <Transition name="modal">
        <div v-if="showAddModal" class="modal-overlay" @click.self="showAddModal = false">
          <div class="modal-card card glass fade-in">
            <div class="modal-header">
              <h2>{{ editingRecipeId ? 'Modifier la recette' : 'Ajouter une recette' }}</h2>
              <button @click="showAddModal = false" class="btn-close-modal"><X /></button>
            </div>
            <div class="modal-body text-left">
              <div class="form-group">
                <label for="recName">Nom de la recette</label>
                <input id="recName" v-model="formName" type="text" class="form-control" placeholder="Ex: Carbonara" />
              </div>

              <div class="form-row">
                <div class="form-group flex-1">
                  <label for="prepTime">Temps de préparation (min)</label>
                  <input id="prepTime" v-model="formPrepTime" type="number" class="form-control" min="0" />
                </div>
                <div class="form-group flex-1 ml-3">
                  <label for="cookTime">Temps de cuisson (min)</label>
                  <input id="cookTime" v-model="formCookTime" type="number" class="form-control" min="0" />
                </div>
              </div>

              <div class="form-group mt-3">
                <label>Ingrédients requis & quantité par part</label>
                <p class="field-tip">Coche un ingrédient et renseigne la quantité par personne :</p>
                <input v-model="ingredientSearch" type="search" class="form-control mb-2" placeholder="Rechercher un ingrédient…" />
                <div class="ingredients-selection-list">
                  <div v-for="item in searchedFoodStockItems" :key="item.id" class="ingredient-select-row flex-row justify-between align-center p-2 mb-1 border-bottom">
                    <label class="checkbox-container export-item mb-0 flex-1">
                      <input type="checkbox" :value="item.id" v-model="formIngredients" @change="onIngredientCheckChanged(item.id!)" />
                      <span class="checkmark"></span>
                      <span class="label-text font-bold">{{ item.data.nom }}</span>
                    </label>
                    <div v-if="formIngredients.includes(item.id!)" class="ingredient-qty-input flex-row align-center gap-1">
                      <span class="text-xs text-sub">Qté / part :</span>
                      <input 
                        type="number" 
                        step="any" 
                        min="0" 
                        v-model.number="formIngredientQuantities[item.id!]" 
                        class="form-control input-xs"
                        style="width: 70px;" 
                        placeholder="1" 
                      />
                      <span class="text-xs text-muted">{{ item.data.unite || 'portion' }}</span>
                    </div>
                  </div>
                  <p v-if="foodStockItems.length === 0" class="field-tip error-text">Aucun ingrédient alimentaire en stock disponible. Crée des fiches dans l'onglet <strong>Stocks</strong> d'abord.</p>
                </div>
              </div>
            </div>
            <div class="modal-footer">
              <button @click="showAddModal = false" class="btn btn-secondary">Annuler</button>
              <button @click="handleSaveRecipe" class="btn btn-primary">
                {{ editingRecipeId ? 'Enregistrer les modifications' : 'Enregistrer la recette' }}
              </button>
            </div>
          </div>
        </div>
      </Transition>
    </Teleport>
  </div>
</template>

<style lang="scss" scoped>
.recipes-view {
  display: flex;
  flex-direction: column;
  gap: 1.5rem;
}

.recipes-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
  gap: 1.25rem;
}

.quantity-control { display: flex; align-items: center; gap: 0.3rem; }
.quantity-control button { width: 30px; min-width: 30px; height: 34px; padding: 0; justify-content: center; flex: 0 0 30px; }
.quantity-control input { width: 3.5rem; min-width: 3.5rem; max-width: 3.5rem; flex: 0 0 3.5rem; box-sizing: border-box; padding-left: 0.25rem; padding-right: 0.25rem; text-align: center; }

.recipe-card {
  padding: 1.25rem;
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  text-align: left;
  cursor: pointer;
  position: relative;
}

.recipe-card-header {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  
  .recipe-icon-wrapper {
    width: 36px;
    height: 36px;
    border-radius: var(--radius-sm);
    background-color: color-mix(in srgb, var(--color-info) 15%, transparent);
    border: 1px solid color-mix(in srgb, var(--color-info) 30%, transparent);
    display: flex;
    align-items: center;
    justify-content: center;
    color: var(--color-primary);
  }
  
  h3 {
    font-size: 1.15rem;
    font-weight: 700;
    margin: 0;
    color: var(--text-primary);
  }
}

.recipe-meta {
  display: flex;
  gap: 1rem;
  font-size: 0.85rem;
  color: var(--text-muted);
  
  .meta-item {
    display: flex;
    align-items: center;
    gap: 0.25rem;
  }
  
  .meta-icon {
    width: 14px;
    height: 14px;
  }
}

.ingredients-preview {
  font-size: 0.85rem;
  color: var(--text-sub);
  line-height: 1.4;
  margin: 0;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  text-overflow: ellipsis;
  flex-grow: 1;
}

.recipe-card-actions {
  display: flex;
  justify-content: flex-end;
  border-top: 1px dashed var(--border-color);
  padding-top: 0.5rem;
  margin-top: 0.25rem;
}

/* Modal layout refinements */
.modal-meta-row {
  display: flex;
  gap: 1rem;
  
  .meta-badge {
    background-color: color-mix(in srgb, var(--color-white) 5%, transparent);
    border: 1px solid var(--border-color);
    border-radius: 999px;
    padding: 0.4rem 0.85rem;
    font-size: 0.85rem;
    font-weight: 600;
    color: var(--text-sub);
    display: flex;
    align-items: center;
    gap: 0.35rem;
    
    .badge-icon {
      width: 14px;
      height: 14px;
      color: var(--color-primary);
    }
  }
}

.ingredients-list {
  list-style: none;
  padding: 0;
  margin: 0;
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.ingredient-item-row {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  font-size: 0.95rem;
  color: var(--text-primary);
  
  .check-icon {
    width: 16px;
    height: 16px;
    color: var(--color-success);
  }
}

.ingredients-selection-list {
  border: 1px solid var(--border-color);
  border-radius: var(--radius-md);
  background-color: color-mix(in srgb, var(--color-black) 15%, transparent);
  max-height: 200px;
  overflow-y: auto;
  padding: 0.5rem;
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}

.no-ingredients, .no-recipe {
  font-style: italic;
  color: var(--text-muted);
  font-size: 0.9rem;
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
.error-text {
  color: var(--color-danger);
}
</style>
