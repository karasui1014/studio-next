/**
 * 「ほかのAIと一緒に使う」で開く、会話できるAI。
 *
 * 開くだけで、書いた内容はアドレスに付けない。
 * アドレスに歌詞を入れると、本人が貼る前に外へ出てしまい、履歴にも残るため。
 */
export const AI_CHATS = [
  { id: 'chatgpt', name: 'ChatGPT', url: 'https://chatgpt.com/' },
  { id: 'claude', name: 'Claude', url: 'https://claude.ai/new' },
  { id: 'gemini', name: 'Gemini', url: 'https://gemini.google.com/app' },
] as const

export const AI_CHAT_NAMES = AI_CHATS.map((c) => c.name).join('・')
