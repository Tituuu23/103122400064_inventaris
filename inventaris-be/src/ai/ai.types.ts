export const GEMINI_GENERATOR = Symbol('GEMINI_GENERATOR');

export interface GeminiGenerateParams {
  model: string;
  systemInstruction: string;
  prompt: string;
  responseMimeType?: string;
}

export interface GeminiGenerator {
  isConfigured(): boolean;
  generateText(params: GeminiGenerateParams): Promise<string>;
}

export interface InventoryStats {
  totalProducts: number;
  totalCategories: number;
  totalUnits: number;
  totalInventoryValue: number;
  lowStockCount: number;
  outOfStockCount: number;
}

export interface RestockPriority {
  name: string;
  sku: string;
  currentStock: number;
  minStock: number;
  suggestedOrder: number;
  reason: string;
}

export interface InventoryAnalysis {
  summary: string;
  restockPriorities: RestockPriority[];
  recommendations: string[];
}
