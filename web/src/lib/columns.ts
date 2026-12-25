// A column of a ClassicTable: what it shows, how it sorts and lines up, and whether
// players may hide it. R is the table's row type.

/** A column of a ClassicTable. `R` is the table's row type. */
export interface Column<R> {
  key: string
  title: string
  /** Shown until the player hides it. */
  shown: boolean
  /** The value sorted on, when it isn't the row field of the same name. */
  sortValue?: (row: R) => string | number
  /** Cells and header line up this way (the header follows its column). */
  align?: 'start' | 'center' | 'end'
  /** The one exception: "#" is centered over right-aligned numbers. */
  headerCenter?: boolean
  /** Always shown: the column that says what each row is (the game, the player). */
  locked?: boolean
  /** May wrap onto more lines; other columns stay on one line. */
  wrap?: boolean
  /** False for columns that can't be sorted (lists of voters). */
  sortable?: boolean
  /** The text the table's search box looks in, when the cell isn't plain text (a game). */
  text?: (row: R) => string
}
