// Your own things (src/api/me.ts).
import { AvatarRefreshAnswer } from '../api/me.ts';
import { apiCall } from './http.ts';

/** Brings your avatar in line with BGG (at most once a minute: ApiError 429 'wait'). */
export const refreshAvatar = () => apiCall('POST', 'me/avatar/refresh', {}, AvatarRefreshAnswer);
