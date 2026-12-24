export interface AuthUser {
  id: string;
  email: string;
}

export interface AuthResponse {
  accessToken: string;
  user: AuthUser;
}

export interface Category {
  id: string;
  name: string;
  _count?: { products: number };
}

export interface Product {
  id: string;
  name: string;
  sku: string;
  description: string | null;
  price: number;
  stock: number;
  minStock: number;
  categoryId: string;
  category: Category;
}

export interface ProductInput {
  name: string;
  sku: string;
  description: string;
  price: number;
  stock: number;
  minStock: number;
  categoryId: string;
}

export interface AiStatus {
  configured: boolean;
  model: string;
}

export interface GenerateDescriptionInput {
  name: string;
  sku?: string;
  categoryName?: string;
  price?: number;
}

export interface GenerateDescriptionResponse {
  description: string;
  model: string;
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

export interface AnalyzeInventoryResponse {
  model: string;
  generatedAt: string;
  stats: InventoryStats;
  analysis: InventoryAnalysis;
}

export interface AiChatResponse {
  answer: string;
  model: string;
  generatedAt: string;
}
