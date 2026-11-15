export const VILAO_MODELS = [
  { value: 'chib/deepseek-v4.1-flash', label: 'DeepSeek V4.1 Flash' },
  { value: 'chib/gemini-3.8-flash', label: 'Gemini 3.8 Flash' },
] as const

export const AI_PROVIDERS = [
  { value: 'gemini', label: 'Gemini', keyLabel: 'Gemini Key (Trả phí)', storageKey: 'ai-gemini-key', placeholder: 'Nhập API Key Gemini riêng (tùy chọn)' },
  { value: 'deepseek', label: 'DeepSeek', keyLabel: 'DeepSeek Key', storageKey: 'ai-deepseek-key', placeholder: 'Nhập sk-...' },
  { value: 'vilao', label: 'Vilao.ai (DeepSeek / Gemini)', keyLabel: 'Vilao.ai API Key', storageKey: 'ai-vilao-key', placeholder: 'Nhập API Key từ Vilao.ai' },
  { value: 'anthropic', label: 'AI miễn phí', keyLabel: 'Gemini Free API Key', storageKey: 'ai-anthropic-key', placeholder: 'Nhập API Key Gemini Free (tùy chọn)' },
] as const

export type AIProvider = typeof AI_PROVIDERS[number]['value']

export function readAIConfig() {
  const saved = localStorage.getItem('ai-active-provider')
  const selected = AI_PROVIDERS.find(provider => provider.value === saved) || AI_PROVIDERS[0]
  return { provider: selected.value, apiKey: localStorage.getItem(selected.storageKey)?.trim() || undefined, ...(selected.value === 'vilao' ? { model: localStorage.getItem('ai-vilao-model')?.trim() || VILAO_MODELS[0].value } : {}) }
}
