// Type check only (never imported): the mock offers exactly the real API's
// functions, with the same signatures, so either can stand behind api/index.ts.
import type * as Http from './http'
import type * as Mock from './mock'

type Functions<T> = { [K in keyof T as T[K] extends (...args: never[]) => unknown ? K : never]: T[K] }

export const mockMatchesHttp: Functions<typeof Http> = {} as Functions<typeof Mock>
export const httpMatchesMock: Functions<typeof Mock> = {} as Functions<typeof Http>
