/** A readable message from anything thrown (TypeScript types caught errors as unknown). */
export const errorMessage = (e: unknown): string => (e instanceof Error ? e.message : String(e))
