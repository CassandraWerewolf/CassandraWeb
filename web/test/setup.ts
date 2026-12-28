// What happy-dom lacks and Vuetify's dialogs use: a visual viewport the size of the window.
if (!('visualViewport' in globalThis)) {
  const viewport = Object.assign(new EventTarget(), { width: 1024, height: 768, offsetLeft: 0, offsetTop: 0, pageLeft: 0, pageTop: 0, scale: 1 })
  Object.defineProperty(globalThis, 'visualViewport', { value: viewport, configurable: true })
}
