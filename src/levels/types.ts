/** One entry of order.json: what level select needs without loading a pack. */
export interface LevelEntry {
  id: string;
  name: string;
  pack: number;
  /** Gets the "Hard Level!" banner. */
  hard?: true;
  milestone?: true;
}
