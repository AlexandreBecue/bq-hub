const API_KEY_STORAGE = 'bq_gemini_api_key';
const MODEL_STORAGE = 'bq_gemini_model';
const LEGACY_KEYS = ['bq_cook_gemini_api_key', 'bq_health_gemini_api_key', 'bq_watch_gemini_api_key'];
const LEGACY_MODELS = ['bq_cook_gemini_model', 'bq_health_gemini_model', 'bq_watch_gemini_model'];

export const DEFAULT_GEMINI_MODEL = 'gemini-2.5-flash';

export function getGeminiApiKey(): string {
  return localStorage.getItem(API_KEY_STORAGE) || LEGACY_KEYS.map(key => localStorage.getItem(key)).find(Boolean) || '';
}

export function setGeminiApiKey(key: string): void {
  const clean = key.trim();
  if (clean) localStorage.setItem(API_KEY_STORAGE, clean);
  else localStorage.removeItem(API_KEY_STORAGE);
}

export function getGeminiModel(): string {
  return localStorage.getItem(MODEL_STORAGE) || LEGACY_MODELS.map(key => localStorage.getItem(key)).find(Boolean) || DEFAULT_GEMINI_MODEL;
}

export function setGeminiModel(model: string): void {
  localStorage.setItem(MODEL_STORAGE, (model || DEFAULT_GEMINI_MODEL).replace(/^models\//, '').trim());
}

export async function listAvailableGeminiModels(apiKey = getGeminiApiKey()): Promise<Array<{ id: string; label: string }>> {
  if (!apiKey) return [];
  const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${apiKey}`);
  if (!response.ok) throw new Error(`Impossible de charger les modèles Gemini (${response.status}).`);
  const result = await response.json();
  return (Array.isArray(result.models) ? result.models : [])
    .filter((model: any) => model.supportedGenerationMethods?.includes('generateContent') && model.name?.includes('gemini'))
    .map((model: any) => ({ id: String(model.name).replace(/^models\//, ''), label: model.displayName || String(model.name).replace(/^models\//, '') }));
}
