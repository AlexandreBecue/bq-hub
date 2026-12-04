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

export function getGeminiApiKey(): string {
  return (
    localStorage.getItem('bq_cook_gemini_api_key') ||
    localStorage.getItem('bq_gemini_api_key') ||
    localStorage.getItem('bq_health_gemini_api_key') ||
    localStorage.getItem('bq_watch_gemini_api_key') ||
    ''
  );
}

export function setGeminiApiKey(key: string) {
  const clean = key.trim();
  localStorage.setItem('bq_cook_gemini_api_key', clean);
  localStorage.setItem('bq_gemini_api_key', clean); // Shared across bq-hub
}

export function getGeminiModel(): string {
  const model = localStorage.getItem('bq_cook_gemini_model') || 'gemini-2.5-flash';
  return model.replace(/^models\//, '').trim();
}

export function setGeminiModel(model: string) {
  const clean = (model || 'gemini-2.5-flash').replace(/^models\//, '').trim();
  localStorage.setItem('bq_cook_gemini_model', clean);
}

export async function listAvailableGeminiModels(apiKey?: string): Promise<Array<{ id: string; label: string }>> {
  const key = apiKey || getGeminiApiKey();
  if (!key) return [];
  try {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${key}`);
    if (!res.ok) {
      throw new Error(`Erreur récupération modèles (${res.status})`);
    }
    const data = await res.json();
    if (Array.isArray(data.models)) {
      return data.models
        .filter((m: any) => m.supportedGenerationMethods?.includes('generateContent') && m.name?.includes('gemini'))
        .map((m: any) => ({
          id: m.name.replace(/^models\//, ''),
          label: m.displayName || m.name.replace(/^models\//, '')
        }));
    }
    return [];
  } catch (err) {
    console.error('Erreur API Gemini listModels:', err);
    return [
      { id: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash (Recommandé)' },
      { id: 'gemini-1.5-flash', label: 'Gemini 1.5 Flash' },
      { id: 'gemini-1.5-pro', label: 'Gemini 1.5 Pro' }
    ];
  }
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
