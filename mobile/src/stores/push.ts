// Notifications (Web Push part D, plan section 6): this phone's subscription, your
// devices and their switches, and your muted games. The Notifications screen and
// a chat room's menu (mute the game) use it; logging out calls forgetThisPhone first.
//
// The two queries stay here until the desktop's Notifications page (step 7.5)
// needs the same ones; then they move to cassy-shared/queries (step 8.6).
import { defineQueryOptions, useQuery, useQueryCache } from '@pinia/colada'
import type { PushDevice, PushKinds, PushSettings } from 'cassy-shared/api'
import {
  addPushDevice,
  forgetPushDevice,
  getPushDevices,
  getPushKey,
  getPushSettings,
  removePushDevice,
  setPushDevice,
  setPushMute,
  testPush,
} from 'cassy-shared/client'
import { keys } from 'cassy-shared/queries'
import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { pushBrowser, type PushSupport } from '@/lib/webPush'
import { useSessionStore } from './session'

/** Your choices for new devices, and your muted games. */
export const pushSettingsQuery = defineQueryOptions({
  key: [...keys.prefs, 'push', 'settings'],
  query: () => getPushSettings(),
  staleTime: 60_000,
})

/** Your devices, newest first. */
export const pushDevicesQuery = defineQueryOptions({
  key: [...keys.prefs, 'push', 'devices'],
  query: () => getPushDevices(),
  staleTime: 60_000,
})

/** This phone's device id in the list, kept in this browser. */
const DEVICE_KEY = 'cassy-push-device'
const savedId = (): number | null => {
  const v = Number(localStorage.getItem(DEVICE_KEY))
  return Number.isInteger(v) && v > 0 ? v : null
}

/** The notification store: this phone, your devices, your muted games. */
export const usePushStore = defineStore('push', () => {
  const cache = useQueryCache()
  const session = useSessionStore()
  const settings = useQuery(() => ({ ...pushSettingsQuery, enabled: session.status === 'in' }))
  const devices = useQuery(() => ({ ...pushDevicesQuery, enabled: session.status === 'in' }))

  /** What this browser can do (asked again each time the screen opens). */
  const support = ref<PushSupport>(pushBrowser().support())
  /** This phone's device id, or null while it gets no notifications. */
  const thisId = ref<number | null>(null)
  /** True while turning this phone on or off. */
  const busy = ref(false)

  /** This phone's row in the device list, or null. */
  const thisDevice = computed<PushDevice | null>(() => devices.data.value?.find((d) => d.id === thisId.value) ?? null)
  /** Your other devices. */
  const otherDevices = computed(() => devices.data.value?.filter((d) => d.id !== thisId.value) ?? [])
  /** The games you muted, newest first. */
  const mutedGames = computed(() => settings.data.value?.mutedGames ?? [])

  /**
   * Checks this phone against the server: whether the browser still has its
   * subscription, and re-adds it (safe to repeat) so the list stays right.
   */
  async function check(): Promise<void> {
    support.value = pushBrowser().support()
    const sub = support.value === 'ready' ? await pushBrowser().current() : null
    if (!sub) {
      thisId.value = null
      localStorage.removeItem(DEVICE_KEY)
      return
    }
    thisId.value = savedId()
    const device = await addPushDevice(sub, 'mobile', pushBrowser().label())
    thisId.value = device.id
    localStorage.setItem(DEVICE_KEY, String(device.id))
    void devices.refresh()
  }

  /**
   * Turns notifications on for this phone: asks permission (the phone asks only
   * after a tap), subscribes, and adds it to your devices.
   * @returns false when the player said no, or Web Push is off on the server
   */
  async function turnOn(): Promise<boolean> {
    busy.value = true
    try {
      const { publicKey } = await getPushKey()
      if (!publicKey) return false
      const sub = await pushBrowser().subscribe(publicKey)
      support.value = pushBrowser().support()
      if (!sub) return false
      const device = await addPushDevice(sub, 'mobile', pushBrowser().label())
      thisId.value = device.id
      localStorage.setItem(DEVICE_KEY, String(device.id))
      cache.setQueryData(pushDevicesQuery.key, [device, ...otherDevices.value])
      return true
    } finally {
      busy.value = false
    }
  }

  /** This phone stops getting notifications: the server forgets it, then the browser drops it. */
  async function forgetThisPhone(): Promise<void> {
    const sub = await pushBrowser().current()
    if (sub) {
      await forgetPushDevice(sub.endpoint).catch(() => {})
      await pushBrowser().unsubscribe()
    }
    thisId.value = null
    localStorage.removeItem(DEVICE_KEY)
  }

  /** Turns this phone off, from the screen's switch. */
  async function turnOff(): Promise<void> {
    busy.value = true
    try {
      await forgetThisPhone()
      cache.setQueryData(pushDevicesQuery.key, otherDevices.value)
    } finally {
      busy.value = false
    }
  }

  /**
   * Sets one device's four switches.
   * @param device - the device
   * @param kinds - all four switches
   */
  async function setKinds(device: PushDevice, kinds: PushKinds): Promise<void> {
    const saved = await setPushDevice(device.id, kinds)
    cache.setQueryData(pushDevicesQuery.key, devices.data.value?.map((d) => (d.id === saved.id ? saved : d)) ?? [saved])
    void settings.refresh() // they became your choices for the next device
  }

  /**
   * Removes one of your other devices from the list.
   * @param device - the device
   */
  async function remove(device: PushDevice): Promise<void> {
    await removePushDevice(device.id)
    cache.setQueryData(pushDevicesQuery.key, devices.data.value?.filter((d) => d.id !== device.id) ?? [])
  }

  /**
   * Asks for a test notification.
   * @param device - one device; left out: all yours
   * @returns how many devices will get it
   */
  async function test(device?: PushDevice): Promise<number> {
    return (await testPush(device?.id)).devices
  }

  /**
   * Whether a game is muted.
   * @param gameId - the game's id
   */
  const isMuted = (gameId: number) => mutedGames.value.some((g) => g.id === gameId)

  /**
   * Mutes or unmutes a game on every device.
   * @param gameId - the game's id
   * @param muted - true: mute
   */
  async function setMute(gameId: number, muted: boolean): Promise<void> {
    const saved: PushSettings = await setPushMute(gameId, muted)
    cache.setQueryData(pushSettingsQuery.key, saved)
  }

  return {
    settings,
    devices,
    support,
    thisId,
    busy,
    thisDevice,
    otherDevices,
    mutedGames,
    check,
    turnOn,
    turnOff,
    forgetThisPhone,
    setKinds,
    remove,
    test,
    isMuted,
    setMute,
  }
})
