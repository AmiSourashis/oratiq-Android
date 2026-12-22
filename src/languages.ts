export type Language = { label: string; locale: string; hints: string[] }

export const LANGUAGES: Language[] = [
  { label: 'English', locale: 'en-IN', hints: ['en'] },
  { label: 'हिन्दी', locale: 'hi-IN', hints: ['hi'] },
  { label: 'Hinglish', locale: 'hi-IN', hints: ['hi', 'en'] },
  { label: 'বাংলা', locale: 'bn-IN', hints: ['bn'] },
]
