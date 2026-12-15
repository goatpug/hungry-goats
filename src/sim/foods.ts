/**
 * The food registry (spec §12). A food's cell code is its index here + 1.
 * `outline` rings the emoji so it stands off its own tint: dark on light tints, pale on dark ones.
 */
export const FOODS = [
  { id: 'red', emoji: '🍓', tint: '#E5484D', boosted: '#D50000', outline: '#5C0812', glyph: '●', name: 'Strawberry' },
  { id: 'orange', emoji: '🥕', tint: '#F76B15', boosted: '#FF8A00', outline: '#5A1E00', glyph: '▲', name: 'Carrot' },
  { id: 'yellow', emoji: '🍋', tint: '#FFD60A', boosted: '#FFF000', outline: '#6B4700', glyph: '★', name: 'Lemon' },
  { id: 'lime', emoji: '🍏', tint: '#8BD450', boosted: '#A6F23A', outline: '#1F4D0C', glyph: '◆', name: 'Green Apple' },
  { id: 'green', emoji: '🥦', tint: '#2F9E44', boosted: '#00703C', outline: '#D4F7C5', glyph: '■', name: 'Broccoli' },
  { id: 'blue', emoji: '🫐', tint: '#3E63DD', boosted: '#0050EF', outline: '#D5E4FF', glyph: '▼', name: 'Blueberry' },
  { id: 'purple', emoji: '🍇', tint: '#8E4EC6', boosted: '#6A00A8', outline: '#EEDCFF', glyph: '✚', name: 'Grapes' },
  { id: 'pink', emoji: '🍑', tint: '#F38BB5', boosted: '#FF9ED8', outline: '#7A1238', glyph: '♥', name: 'Peach' },
  { id: 'brown', emoji: '🍫', tint: '#7A4A2A', boosted: '#5A2D0C', outline: '#F8DDBE', glyph: '▬', name: 'Chocolate' },
  { id: 'tan', emoji: '🍞', tint: '#D9A866', boosted: '#E0B080', outline: '#5C3410', glyph: '◐', name: 'Bread' },
  { id: 'white', emoji: '🍙', tint: '#F4F1EA', boosted: '#FFFFFF', outline: '#4E5B66', glyph: '○', name: 'Rice Ball' },
  { id: 'black', emoji: '🫒', tint: '#2B2B2B', boosted: '#000000', outline: '#E6EDC0', glyph: '✖', name: 'Olive' },
] as const;

export type FoodId = (typeof FOODS)[number]['id'];
export type Diet = FoodId | 'can';

export const EMPTY = 0;
export const CAN = FOODS.length + 1;
export const ROCK = CAN + 1;
/** Added to a food code while the wrapper is still on. */
export const WRAPPED = 32;

const codes = new Map<string, number>([...FOODS.map((f, i) => [f.id, i + 1] as const), ['can', CAN]]);

export function dietCode(id: string): number {
  const code = codes.get(id);
  if (code === undefined) throw new Error(`Unknown food "${id}"`);
  return code;
}

export const isDiet = (id: string): boolean => codes.has(id);
export const codeToDiet = (code: number): Diet => (code === CAN ? 'can' : FOODS[code - 1]!.id);
/** What a goat must crave to bite this cell; ROCK and EMPTY never match a goat. */
export const baseCode = (cell: number): number => cell & (WRAPPED - 1);
export const isEdible = (cell: number): boolean => cell !== EMPTY && cell !== ROCK;
export const cellUnits = (cell: number): number => (!isEdible(cell) ? 0 : cell & WRAPPED ? 2 : 1);
