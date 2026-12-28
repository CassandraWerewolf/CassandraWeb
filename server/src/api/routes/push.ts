// Web Push notifications (plan "Web Push notifications", part A; shapes and
// the list of addresses: cassy-shared/api push.ts). All but the key need a
// login; a device that isn't yours answers 404, as one that doesn't exist.
// The endpoint only ever arrives in a request body, so it never reaches the
// request log.

import type { FastifyInstance } from 'fastify';
import {
  PushDevice,
  PushDeviceForget,
  PushDeviceRename,
  PushDeviceSet,
  PushKey,
  PushSettings,
  PushSettingsSet,
  PushSubscriptionAdd,
  PushTestAsk,
  PushTestAsked,
} from 'cassy-shared/api';
import { z } from 'zod';
import { addDevice, askTest, BAD_SUBSCRIPTION, forgetDevice, getSettings, listDevices, removeDevice, renameDevice, saveSettings, setDevice, setMute } from '../../push/settings.ts';
import { answer, body, idParam } from '../shapes.ts';

const players = { config: { login: true } } as const;

/**
 * Registers the Web Push routes.
 * @param api - the /api scope
 * @param publicKey - the VAPID public key (CASSY_VAPID_PUBLIC_KEY), or null: push is off
 */
export function pushRoutes(api: FastifyInstance, publicKey: string | null): void {
  // The server's VAPID public key, which a browser needs to subscribe to Web Push.
  api.get('/push/key', { config: { public: true } }, async () => answer(PushKey, { publicKey }));

  api.post('/me/push/subscriptions', players, async (req) => {
    const b = body(req, PushSubscriptionAdd, BAD_SUBSCRIPTION);
    return answer(PushDevice, await addDevice(req.auth, b));
  });

  api.get('/me/push/subscriptions', players, async (req) => answer(z.array(PushDevice), await listDevices(req.auth)));

  api.put('/me/push/subscriptions/:id', players, async (req) => {
    const b = body(req, PushDeviceSet, 'Send kinds: messages, mentionsThreads, dusk and dawn, each true or false.');
    return answer(PushDevice, await setDevice(req.auth, idParam(req, 'id'), b.kinds));
  });

  api.put('/me/push/subscriptions/:id/label', players, async (req) => {
    const b = body(req, PushDeviceRename, 'Send label: a name of 1 to 100 characters, without < or >.');
    return answer(PushDevice, await renameDevice(req.auth, idParam(req, 'id'), b.label));
  });

  api.delete('/me/push/subscriptions/:id', players, async (req, reply) => {
    await removeDevice(req.auth, idParam(req, 'id'));
    return reply.code(204).send();
  });

  api.delete('/me/push/subscriptions', players, async (req, reply) => {
    const b = body(req, PushDeviceForget, "Send this device's endpoint.");
    await forgetDevice(req.auth, b.endpoint);
    return reply.code(204).send();
  });

  api.get('/me/push/settings', players, async (req) => answer(PushSettings, await getSettings(req.auth)));

  api.put('/me/push/settings', players, async (req) => {
    const b = body(req, PushSettingsSet, 'Send kinds: messages, mentionsThreads, dusk and dawn, each true or false.');
    return answer(PushSettings, await saveSettings(req.auth, b.kinds));
  });

  api.put('/me/push/mutes/:game', players, async (req) => answer(PushSettings, await setMute(req.auth, idParam(req, 'game'), true)));
  api.delete('/me/push/mutes/:game', players, async (req) => answer(PushSettings, await setMute(req.auth, idParam(req, 'game'), false)));

  api.post('/me/push/test', players, async (req) => {
    const b = body(req, PushTestAsk, 'Send nothing, or the id of one of your devices.');
    return answer(PushTestAsked, await askTest(req.auth, b.id));
  });
}
