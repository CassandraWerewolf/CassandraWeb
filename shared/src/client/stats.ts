// Fun Statistics (src/api/stats.ts has the list and the rules).
import { Stats, StatResult, type StatTop } from '../api/stats.ts';
import { apiCall } from './http.ts';

/** The game counts and the stats to choose from. */
export const stats = () => apiCall('GET', 'stats', undefined, Stats);

/** One stat's first rows: 10 (the default), 25, 50 or all. */
export const stat = (id: number, top: StatTop = '10') => apiCall('GET', `stats/${id}?top=${top}`, undefined, StatResult);
