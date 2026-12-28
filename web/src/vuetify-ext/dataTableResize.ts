// Column resizing for v-data-table, written the way Vuetify writes its own table
// features (compare VDataTable/composables/sort.ts): the table provides the state,
// each header's resizer injects it. Nothing here knows about Cassandra, so it can be
// offered upstream or shared as a package (see README.md).

import { inject, nextTick, provide, ref, type InjectionKey, type Ref } from 'vue'
import { useRtl } from 'vuetify'

/** Column widths in pixels, by column key: the `v-model:column-widths` value. */
export type ColumnWidths = Record<string, number>

/** What resizing needs to know about a column (a subset of Vuetify's DataTableHeader). */
export interface ResizableColumn {
  key?: string | null
  title?: string
  /** False keeps the column at its width (Vuetify's `sortable: false` pattern). */
  resizable?: boolean
  minWidth?: number | string
  maxWidth?: number | string
}

/** Narrowest a column may go unless its header says otherwise: room for padding and an arrow. */
export const DEFAULT_MIN_WIDTH = 24
/** Pixels per arrow key press (five times that with Shift). */
export const KEYBOARD_STEP = 10

/** The column-resize state a v-data-table provides to its header resizers. */
export interface DataTableResize {
  /** The key of the column being dragged, if any. */
  resizing: Ref<string | null>
  /** Whether a column may be resized. */
  isResizable: (column: ResizableColumn) => boolean
  /** A column's set width in px, if any. */
  width: (column: ResizableColumn) => number | undefined
  /** The narrowest and widest a column may be, in px. */
  bounds: (column: ResizableColumn) => { min: number; max: number }
  /** Start a drag from the resizer's pointerdown. Escape during the drag puts it back. */
  start: (column: ResizableColumn, event: PointerEvent) => void
  /** Widen (or with a negative delta narrow) a column: the keyboard's way to resize. */
  resizeBy: (column: ResizableColumn, delta: number) => void
  /** Size a column to its contents (its widest cell, unwrapped), as a spreadsheet does on double-click. */
  fit: (column: ResizableColumn) => Promise<void>
}

/** The injection key the resize state is provided under. */
export const VDataTableResizeSymbol: InjectionKey<DataTableResize> = Symbol.for('vuetify:data-table-resize')

/** A width given as a number or a "120px" string, in pixels; anything else (%, em) is ignored. */
export function toPixels(value: number | string | undefined): number | undefined {
  if (typeof value === 'number') return value
  const match = typeof value === 'string' ? /^(\d+(?:\.\d+)?)(px)?$/.exec(value.trim()) : null
  return match ? Number(match[1]) : undefined
}

/**
 * Provides the resize state to a table's headers.
 * @param options - The widths, columns, whether resizing is on, the table element and the measuring flag.
 * @returns The resize state.
 */
export function provideResize(options: {
  widths: Ref<ColumnWidths>
  columns: Ref<readonly ResizableColumn[]>
  resizable: Ref<boolean>
  /** The v-data-table's root element; header cells carry data-column-key. */
  table: Ref<HTMLElement | undefined>
  /** True while the table draws at its contents' width, without the set widths, to measure one. */
  measuring: Ref<boolean>
}): DataTableResize {
  const { widths, columns, resizable, table, measuring } = options
  const { isRtl } = useRtl()
  const resizing = ref<string | null>(null)

  // A bound v-model only catches up when the parent re-renders, so two writes in one
  // event (record every width, then change one) would lose the first. Read our own
  // latest write until then.
  let latest: ColumnWidths | null = null
  function read(): ColumnWidths {
    return latest ?? widths.value
  }
  function write(next: ColumnWidths) {
    latest = next
    widths.value = next
    void nextTick(() => (latest = null))
  }

  function cell(key: string) {
    return table.value?.querySelector<HTMLElement>(`thead th[data-column-key="${CSS.escape(key)}"]`) ?? null
  }

  function bounds(column: ResizableColumn) {
    return { min: toPixels(column.minWidth) ?? DEFAULT_MIN_WIDTH, max: toPixels(column.maxWidth) ?? Number.POSITIVE_INFINITY }
  }

  function setWidth(column: ResizableColumn, px: number) {
    const { min, max } = bounds(column)
    write({ ...read(), [column.key!]: Math.round(Math.min(max, Math.max(min, px))) })
  }

  /**
   * Before the first change, take every column's width as it is drawn now, so moving
   * one edge moves only that column (the table switches to fixed layout).
   */
  function freeze() {
    const next = { ...read() }
    let changed = false
    for (const c of columns.value) {
      if (!c.key || next[c.key] !== undefined) continue
      const el = cell(c.key)
      if (el) {
        next[c.key] = el.offsetWidth
        changed = true
      }
    }
    if (changed) write(next)
  }

  function isResizable(column: ResizableColumn) {
    if (!resizable.value || !column.key) return false
    const own = columns.value.find((c) => c.key === column.key)
    return (own?.resizable ?? column.resizable) !== false
  }

  function start(column: ResizableColumn, event: PointerEvent) {
    if (!isResizable(column) || event.button !== 0) return
    const before = { ...read() }
    freeze()
    const handle = event.currentTarget as HTMLElement
    const startX = event.clientX
    const startWidth = read()[column.key!] ?? cell(column.key!)?.offsetWidth ?? 0
    resizing.value = column.key!
    handle.setPointerCapture(event.pointerId)
    document.documentElement.classList.add('v-data-table--resizing')

    const move = (e: PointerEvent) => setWidth(column, startWidth + (e.clientX - startX) * (isRtl.value ? -1 : 1))
    const cancel = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      write(before)
      end()
    }
    function end() {
      resizing.value = null
      document.documentElement.classList.remove('v-data-table--resizing')
      handle.removeEventListener('pointermove', move)
      handle.removeEventListener('pointerup', end)
      handle.removeEventListener('pointercancel', end)
      window.removeEventListener('keydown', cancel, true)
    }
    handle.addEventListener('pointermove', move)
    handle.addEventListener('pointerup', end)
    handle.addEventListener('pointercancel', end)
    window.addEventListener('keydown', cancel, true)
  }

  function resizeBy(column: ResizableColumn, delta: number) {
    if (!isResizable(column)) return
    freeze()
    setWidth(column, (read()[column.key!] ?? 0) + delta)
  }

  async function fit(column: ResizableColumn) {
    if (!isResizable(column)) return
    // Draw the table once at its contents' width, without the set widths (before the
    // browser paints), read this column's width, then put the others back.
    measuring.value = true
    await nextTick()
    const natural = cell(column.key!)?.offsetWidth
    measuring.value = false
    if (natural !== undefined) setWidth(column, natural)
  }

  const api: DataTableResize = {
    resizing,
    isResizable,
    width: (column) => (column.key ? widths.value[column.key] : undefined),
    bounds,
    start,
    resizeBy,
    fit,
  }
  provide(VDataTableResizeSymbol, api)
  return api
}

/**
 * The resize state of the table around this header.
 * @throws Error when no table provides it.
 */
export function useResize(): DataTableResize {
  const api = inject(VDataTableResizeSymbol)
  if (!api) throw new Error('[Vuetify] Could not find injected data table resize')
  return api
}
