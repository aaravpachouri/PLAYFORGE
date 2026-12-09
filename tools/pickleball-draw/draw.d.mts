// Type shim so the TypeScript app can import the plain-JS draw logic unchanged.
export class DrawError extends Error {}
export const generateOptions: (players: any, options?: any) => any;
export const backToBackFloor: (draw: any) => any;
export const breakStats: (draw: any) => any;
export const breakSummary: (...args: any[]) => string;
export const sittersOf: (draw: any) => any;
export const validateDraw: (draw: any, rules: any) => string[];
export const formatForWhatsApp: (draw: any, title?: string) => string;
export const parseRules: (text: string, players: any) => { rules: any[]; errors: string[] };
export const describeRule: (rule: any, players: any) => string;
export const checkedMessage: (n: number) => string;
export const repeatedMatches: (draw: any) => number;
export const repeatNote: (draw: any) => string;
