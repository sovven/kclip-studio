export type Category = { id: string; label: string; kind?: "hot"; q?: string[]; ch?: string[]; custom?: boolean };
export const CATEGORIES: Category[];
export const BLOCK: RegExp;
export const NEWS: RegExp;
export const DANCE: RegExp;
export function titleOk(t?: string): boolean;
