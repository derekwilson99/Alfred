import type { FrequencyUnit } from './recurrence';

export type Slot = 'breakfast' | 'lunch' | 'dinner' | 'snack';
export const SLOTS: Slot[] = ['breakfast', 'lunch', 'dinner', 'snack'];

export interface ChoreItem {
  kind: 'chore'; choreId: number; title: string; notes: string; date: string;
  status: 'due' | 'overdue' | 'projected' | 'done';
  recurring: boolean; every: number | null; unit: FrequencyUnit | null;
  /** Set only when status is "done". */
  completionId?: number; canUndo?: boolean; dueDate?: string; completedBy?: string | null;
}
export interface MealItem {
  kind: 'home' | 'restaurant'; mealId: number; title: string; date: string; slot: Slot;
  recipeId: number | null; onGroceryList: boolean;
}
export type CalendarItem = ChoreItem | MealItem;
export interface CalendarResponse { today: string; items: CalendarItem[]; overdue: ChoreItem[] }

export interface Ingredient { quantity: number | null; unit: string; name: string }
export interface Recipe { id: number; title: string; ingredients: Ingredient[]; steps: string[] }
export interface RecipeSummary { id: number; title: string; ingredientCount: number }
