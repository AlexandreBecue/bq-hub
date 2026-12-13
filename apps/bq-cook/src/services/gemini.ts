/**
 * Gemini AI Culinary Assistant Service for bq-cook
 * Provides personalized meal recommendations based on purchase history,
 * consumed meals, forgotten recipes, and current stock.
 */
import { 
  getPurchaseRecords, 
  getPlanningRecords, 
  getRecipeRecords, 
  getStockRecords 
} from '../db/queries';
import { getGeminiApiKey as getSharedGeminiApiKey, setGeminiApiKey as setSharedGeminiApiKey, getGeminiModel as getSharedGeminiModel, setGeminiModel as setSharedGeminiModel, listAvailableGeminiModels as listSharedGeminiModels } from '@bq/theme/gemini';

export function getGeminiApiKey(): string {
  return getSharedGeminiApiKey();
}

export function setGeminiApiKey(key: string) {
  setSharedGeminiApiKey(key);
}

export function getGeminiModel(): string {
  return getSharedGeminiModel();
}

export function setGeminiModel(model: string) {
  setSharedGeminiModel(model);
}

export async function listAvailableGeminiModels(apiKey?: string): Promise<Array<{ id: string; label: string }>> {
  return listSharedGeminiModels(apiKey);
}

export interface CulinaryContext {
  frequentlyPurchased: Array<{ nom: string; count: number }>;
  regularlyConsumed: Array<{ titre: string; count: number; lastDate: string }>;
  forgottenMeals: Array<{ nom: string; lastConsumed: string }>;
  currentStock: Array<{ nom: string; quantite: number; unite: string }>;
}

export interface MealSuggestion {
  titre: string;
  description: string;
  type: 'frequent' | 'oublie' | 'stock' | 'express' | 'equilibre';
  typeLabel: string;
  ingredients: string[];
  tempsPreparation?: number;
}

export type CookAssistantActionType = 'create_recipe' | 'update_recipe' | 'create_ingredient' | 'update_ingredient' | 'create_meal' | 'update_meal';

export interface CookAssistantAction {
  type: CookAssistantActionType;
  targetId?: string;
  summary: string;
  data: Record<string, unknown>;
}

export interface CookAssistantContext {
  stock: Array<{ id: string; nom: string; categorie?: string; unite?: string; quantite?: number; seuil_d_alerte?: number }>;
  recipes: Array<{ id: string; nom: string; ingredients: string[]; temps_de_preparation?: number; temps_de_cuisson?: number }>;
  meals: Array<{ id: string; date: string; moment: string; statut: string; titre: string; recetteId?: string; ingredients: string[]; convives?: number; commentaire?: string }>;
  frequentProducts: Array<{ nom: string; count: number }>;
  pendingProposals?: Array<{ type: CookAssistantActionType; summary: string; data: Record<string, unknown> }>;
}

export async function chatWithCookAssistant(
  message: string,
  history: Array<{ role: 'user' | 'assistant'; text: string }>,
  context: CookAssistantContext
): Promise<{ reply: string; actions: CookAssistantAction[] }> {
  const apiKey = getGeminiApiKey();
  if (!apiKey) throw new Error('Clé API Gemini non configurée. Rends-toi dans les Paramètres pour la renseigner.');
  const model = getGeminiModel();
  const systemInstruction = `Tu es l'assistant conversationnel de bq-cook. Tu peux conseiller l'utilisateur sur ses ingrédients, recettes, repas planifiés et habitudes, proposer des idées de repas, et préparer des changements de données.
Réponds toujours en JSON strict: {"reply":"réponse naturelle en français","actions":[{"type":"create_recipe|update_recipe|create_ingredient|update_ingredient|create_meal|update_meal","targetId":"id requis pour update","summary":"description claire de la proposition","data":{}}]}.
Règles pour les actions:
- Ne propose une action que si l'utilisateur la demande ou demande explicitement une suggestion de changement. Ne modifie jamais les données directement.
- Toute action est une proposition qui sera montrée à l'utilisateur et appliquée seulement après sa confirmation.
- Pour les recettes: data={"nom":"","ingredients":["id-ingrédient"],"temps_de_preparation":15,"temps_de_cuisson":20}. Utilise uniquement des IDs d'ingrédients présents dans le contexte; pour créer un ingrédient d'abord, propose cette action séparément et n'invente pas d'ID.
- Pour un ingrédient: data={"nom":"","categorie":"Épicerie Salée","unite":"g","quantite":0,"seuil_d_alerte":0}. Catégories permises: Viandes & Poissons, Fruits & Légumes, Produits Laitiers, Épicerie Sucrée, Épicerie Salée, Boissons, Hygiène.
- Pour un repas: data={"date":"YYYY-MM-DD","moment":"Midi|Soir|Autre","statut":"Prévu|Préparé|Consommé","titre":"","recetteId":"id de recette ou chaîne vide","ingredients":["id-ingrédient"],"convives":1,"commentaire":""}. N'utilise que des IDs existants pour modifier une recette ou un ingrédient.
- Les actions update doivent préciser le targetId exact fourni dans le contexte, et data doit inclure les champs complets à enregistrer.
- Si l'utilisateur demande d'ajuster une proposition en attente, propose sa version corrigée dans une nouvelle action complète; il pourra refuser l'ancienne.
- Si l'utilisateur demande une action mais qu'il manque des informations nécessaires, pose une question dans reply et retourne actions=[] . N'invente pas de posologie, quantité, date ou autre donnée personnelle.
- Pour les demandes de conseils sans action demandée, retourne actions=[]. Ne répète pas les actions de messages antérieurs; ne propose que celles liées au dernier message.
`;
  const recentHistory = history.slice(-12);
  while (recentHistory[0]?.role === 'assistant') recentHistory.shift();
  const contents = [
    ...recentHistory.map(item => ({ role: item.role === 'assistant' ? 'model' : 'user', parts: [{ text: item.text }] })),
    { role: 'user', parts: [{ text: `CONTEXTE ACTUEL (IDs inclus):\n${JSON.stringify(context)}\n\nDernière demande: ${message}` }] }
  ];
  const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ systemInstruction: { parts: [{ text: systemInstruction }] }, contents, generationConfig: { temperature: 0.5, responseMimeType: 'application/json' } })
  });
  if (!response.ok) throw new Error(`Erreur API Gemini (${response.status}): ${await response.text()}`);
  const result = await response.json();
  const raw = result.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!raw) throw new Error('Gemini n’a pas retourné de réponse.');
  try {
    const parsed = JSON.parse(raw);
    const allowed = new Set<CookAssistantActionType>(['create_recipe', 'update_recipe', 'create_ingredient', 'update_ingredient', 'create_meal', 'update_meal']);
    const actions = Array.isArray(parsed.actions) ? parsed.actions.filter((action: any) =>
      allowed.has(action?.type) && action?.data && typeof action.data === 'object' && typeof action.summary === 'string'
    ).slice(0, 5) : [];
    return { reply: String(parsed.reply || 'Comment puis-je t’aider dans bq-cook ?'), actions };
  } catch {
    throw new Error('Réponse invalide reçue de Gemini. Réessaie avec une demande plus précise.');
  }
}

/**
 * Builds analytical context from user's historical purchases, recipes, planning, and stocks.
 */
export async function buildCulinaryContext(): Promise<CulinaryContext> {
  const [purchases, plannings, recipes, stocks] = await Promise.all([
    getPurchaseRecords(),
    getPlanningRecords(),
    getRecipeRecords(),
    getStockRecords()
  ]);

  // 1. Frequently purchased products (frequency count)
  const purchaseCounts: Record<string, number> = {};
  for (const p of purchases) {
    const name = String(p.data.produit_generique || p.data.article || '').trim();
    if (!name) continue;
    purchaseCounts[name] = (purchaseCounts[name] || 0) + 1;
  }
  const frequentlyPurchased = Object.entries(purchaseCounts)
    .map(([nom, count]) => ({ nom, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 15);

  // 2. Regularly consumed meals
  const recipeMap: Record<string, string> = {};
  recipes.forEach(r => {
    if (r.id) recipeMap[r.id] = String(r.data.nom || '').trim();
  });

  const consumedCounts: Record<string, { count: number; lastDate: string }> = {};
  const consumedMeals = plannings.filter(p => p.data.statut === 'Consommé');
  for (const c of consumedMeals) {
    const title = String(c.data.titre || (c.data.repas ? recipeMap[c.data.repas] : '') || 'Repas').trim();
    const date = String(c.data.date || '');
    if (!consumedCounts[title]) {
      consumedCounts[title] = { count: 0, lastDate: date };
    }
    consumedCounts[title].count += 1;
    if (date > consumedCounts[title].lastDate) {
      consumedCounts[title].lastDate = date;
    }
  }

  const regularlyConsumed = Object.entries(consumedCounts)
    .map(([titre, info]) => ({ titre, count: info.count, lastDate: info.lastDate }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 10);

  // 3. Forgotten meals (recipes not consumed in the last 20+ days or never consumed)
  const now = new Date();
  const twentyDaysAgo = new Date(now.getTime() - 20 * 24 * 3600 * 1000).toISOString().split('T')[0];
  const forgottenMeals: Array<{ nom: string; lastConsumed: string }> = [];

  for (const r of recipes) {
    const rName = String(r.data.nom || '').trim();
    const matchingConsumption = consumedCounts[rName];
    if (!matchingConsumption) {
      forgottenMeals.push({ nom: rName, lastConsumed: 'Jamais cuisiné' });
    } else if (matchingConsumption.lastDate < twentyDaysAgo) {
      forgottenMeals.push({ nom: rName, lastConsumed: matchingConsumption.lastDate });
    }
  }

  // 4. Current food stock available
  const currentStock = stocks
    .filter(s => {
      const cat = (s.data.categorie || '').toLowerCase();
      const isNonFood = cat.includes('hygiène') || cat.includes('hygiene') || cat.includes('entretien') || cat.includes('bazar');
      return !isNonFood && (Number(s.data.quantite) || 0) > 0;
    })
    .map(s => ({
      nom: String(s.data.nom || '').trim(),
      quantite: Number(s.data.quantite) || 0,
      unite: String(s.data.unite || 'unité').trim()
    }))
    .slice(0, 30);

  return {
    frequentlyPurchased,
    regularlyConsumed,
    forgottenMeals: forgottenMeals.slice(0, 8),
    currentStock
  };
}

/**
 * Request Gemini AI for personalized meal suggestions.
 */
export async function getMealSuggestions(userPrompt?: string): Promise<{ suggestions: MealSuggestion[]; commentary: string }> {
  const apiKey = getGeminiApiKey();
  if (!apiKey) {
    throw new Error('Clé API Gemini non configurée. Rends-toi dans les Paramètres pour la renseigner.');
  }

  const model = getGeminiModel();
  const context = await buildCulinaryContext();

  const stockSummary = context.currentStock.length > 0
    ? context.currentStock.map(s => `- ${s.nom} : ${s.quantite} ${s.unite}`).join('\n')
    : 'Aucun produit spécifique en stock.';

  const frequentSummary = context.frequentlyPurchased.length > 0
    ? context.frequentlyPurchased.map(p => `- ${p.nom} (acheté ${p.count} fois)`).join('\n')
    : 'Pas encore assez de tickets de caisse scannés.';

  const regularSummary = context.regularlyConsumed.length > 0
    ? context.regularlyConsumed.map(c => `- ${c.titre} (consommé ${c.count} fois, dernier le ${c.lastDate})`).join('\n')
    : 'Aucun repas consommé archivé.';

  const forgottenSummary = context.forgottenMeals.length > 0
    ? context.forgottenMeals.map(f => `- ${f.nom} (dernier : ${f.lastConsumed})`).join('\n')
    : 'Toutes les recettes ont été cuisinées récemment.';

  const systemInstruction = `Tu es l'assistant culinaire intelligent et bienveillant de l'application bq-cook.
Ton rôle est de proposer des idées de repas adaptées au foyer en t'appuyant rigoureusement sur :
1. Les produits fréquemment achetés (leurs goûts et habitudes de courses).
2. Les repas régulièrement consommés (plats réconfortants ou favoris).
3. Les repas oubliés depuis un moment (anciennes recettes qu'ils aiment mais n'ont pas faites depuis longtemps).
4. Le stock d'ingrédients actuellement disponible (pour éviter le gaspillage alimentaire).

Tu dois répondre UNIQUEMENT au format JSON valide avec la structure suivante :
{
  "commentary": "Court message chaleureux et inspirant (1 à 2 phrases) résumant ton approche (ex: 'Voici 4 idées de repas qui valorisent ton stock actuel et remettent au menu une recette oubliée !')",
  "suggestions": [
    {
      "titre": "Nom du plat appétissant et précis",
      "description": "Explication courte (1 phrase) expliquant pourquoi ce repas est pertinent et comment le préparer simplement",
      "type": "stock" | "oublie" | "frequent" | "express" | "equilibre",
      "typeLabel": "Anti-gaspillage Stock" | "Recette Oubliée" | "Habitude du Foyer" | "Express (-20 min)" | "Équilibré & Léger",
      "ingredients": ["Ingrédient 1", "Ingrédient 2"],
      "tempsPreparation": 15
    }
  ]
}
Génère entre 3 et 5 suggestions variées et gourmandes. Ne mets aucun texte en dehors du bloc JSON.`;

  const userQuery = userPrompt?.trim() || "Propose-moi des idées de repas équilibrées et gourmandes pour les prochains jours en piochant dans mes habitudes, mes recettes oubliées et mon stock.";

  const prompt = `Voici le profil culinaire du foyer :

### Ingrédients actuellement en stock :
${stockSummary}

### Produits les plus fréquemment achetés lors des courses :
${frequentSummary}

### Repas régulièrement consommés :
${regularSummary}

### Recettes de la maison oubliées ou non cuisinées récemment :
${forgottenSummary}

---
Demande de l'utilisateur :
"${userQuery}"`;

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;

  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: systemInstruction }] },
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: {
        temperature: 0.7,
        responseMimeType: "application/json"
      }
    })
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Erreur API Gemini (${res.status}): ${errText}`);
  }

  const data = await res.json();
  const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text || '';
  
  try {
    const parsed = JSON.parse(rawText);
    return {
      commentary: parsed.commentary || 'Voici quelques suggestions de repas :',
      suggestions: Array.isArray(parsed.suggestions) ? parsed.suggestions : []
    };
  } catch (err) {
    console.error('Erreur parsing JSON Gemini:', rawText, err);
    throw new Error('Réponse invalide reçue de Gemini. Veuillez réessayer.');
  }
}
