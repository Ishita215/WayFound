/** "Café McDonald's" becomes ["cafe", "mcdonalds"], so accents, capitals and punctuation never matter. */
export const simplify = (s: string) => [...new Set(s.normalize('NFKD').replace(/[\u0300-\u036f'’`]/g, '').toLowerCase().split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean))];
export const wordsOf = (l: { name: string; address?: string | null; city?: string | null; category: string }) => simplify([l.name, l.address, l.city, l.category].filter(Boolean).join(' ')).slice(0, 60);
