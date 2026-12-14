// Where the field-work switch stands. Kept on its own (it imports only the store) so that anything, the phone alert
// sender included, can ask without a circle of imports. No saved value means ON: the way the system always ran.
import { kv } from './store.js';

export const FIELD_KEY = 'v2:field';
export const fieldState = async (env) => (await kv(env).get(FIELD_KEY)) || { on: true };
export const onHold = async (env) => (await fieldState(env)).on === false;
