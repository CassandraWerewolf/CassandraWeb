// Your saved choices (src/api/prefs.ts has the rules).
import { PrefsAnswer, PrefsSaved, type Prefs } from '../api/prefs.ts';
import { apiCall } from './http.ts';

/** Your account's saved choices; prefs is null until the first save. */
export const getPrefs = () => apiCall('GET', 'me/prefs', undefined, PrefsAnswer);

/** Save the whole document (the last save wins). */
export const savePrefs = (prefs: Prefs) => apiCall('PUT', 'me/prefs', prefs, PrefsSaved);
