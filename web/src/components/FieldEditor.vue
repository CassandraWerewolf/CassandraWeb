<!-- An editor that opens next to what it edits: a pencil (or your own #activator), and a
     Vuetify v-menu anchored to it holding a v-confirm-edit, which edits a copy and
     offers Cancel and Save. The menu follows the page when it scrolls, flips to stay on
     screen, and once something has changed it stays open until Save or Cancel (clicking
     outside an unchanged editor just closes it). Save emits the new value; the mockup's
     parent applies it and reports the request (stores/mockSave.ts). -->
<script setup lang="ts" generic="T">
import { mdiPencil } from '@mdi/js'
import { defineComponent, ref, shallowRef, watch, type Ref } from 'vue'

const props = withDefaults(
  defineProps<{
    /** "the deadlines", "redshark92's seat": for the pencil's label and the card title. */
    what: string
    /** The current value; the form edits a copy of it. */
    value: T
    width?: number | string
    location?: 'bottom start' | 'bottom end' | 'end' | 'start' | 'top start'
    /** The card's title; "Change <what>" by default. */
    title?: string
    /** The Save button's text and colour ("Remove game" in red, for a confirm). */
    okText?: string
    okColor?: string
    /** Save also works with nothing changed (a confirm, or a setting saved as it is). */
    allowPristine?: boolean
    /** Save works only while this says the form is ready. */
    valid?: (value: T) => boolean
  }>(),
  { width: 340, location: 'bottom start', title: undefined, okText: 'Save', okColor: undefined, valid: undefined },
)
const emit = defineEmits<{ save: [value: T]; 'update:open': [open: boolean] }>()

const open = ref(false)
// The form starts from the value as it is when the editor opens: v-confirm-edit starts
// over whenever its value changes, so a page update while you type mustn't reach it.
const snapshot = shallowRef(props.value)
watch(open, (v) => {
  if (v) snapshot.value = props.value
  emit('update:open', v)
})

/** Whether the form still matches the saved value (from v-confirm-edit). */
const pristine = ref(true)
// v-confirm-edit tells only its slot whether anything changed; this passes it up.
const ReportPristine = defineComponent({
  props: { value: { type: Boolean, required: true } },
  emits: ['change'],
  setup(p, { emit: send }) {
    watch(
      () => p.value,
      (v) => send('change', v),
      { immediate: true },
    )
    return () => null
  },
})

// Every input in an editor: outlined and compact, like the notes pop-up, with room
// under it only for a message it has (a text box keeps its counter).
const field = { variant: 'outlined', density: 'compact', hideDetails: 'auto' } as const
const FORM_DEFAULTS = {
  VTextField: field,
  VTextarea: { variant: 'outlined', density: 'compact' },
  VSelect: field,
  VAutocomplete: field,
  VNumberInput: field,
  VDateInput: field,
  VTimeInput: field,
  VCheckbox: { density: 'compact', hideDetails: true },
}

function onSave(value: unknown) {
  emit('save', value as T)
  open.value = false
}
</script>

<template>
  <v-menu
    v-model="open"
    :close-on-content-click="false"
    :persistent="!pristine"
    scroll-strategy="reposition"
    :location="location"
    offset="4"
  >
    <template #activator="{ props: menu }">
      <slot name="activator" :props="menu">
        <v-btn v-bind="menu" :icon="mdiPencil" size="x-small" density="compact" variant="text" :title="`Change ${what}`" :aria-label="`Change ${what}`" />
      </slot>
    </template>

    <v-card :width="width" border class="field-editor">
      <v-card-title class="editor-title">{{ title ?? `Change ${what}` }}</v-card-title>
      <v-confirm-edit :model-value="snapshot" hide-actions @save="onSave" @cancel="open = false">
        <template #default="{ model, save, cancel, isPristine }">
          <ReportPristine :value="isPristine" @change="(v: boolean) => (pristine = v)" />
          <v-card-text class="pt-2 pb-0 editor-body">
            <v-defaults-provider :defaults="FORM_DEFAULTS">
              <slot :model="model as Ref<T>" :close="() => (open = false)" />
            </v-defaults-provider>
          </v-card-text>
          <v-card-actions>
            <v-spacer />
            <!-- v-confirm-edit's own save and cancel, on buttons that can say "Remove game". -->
            <v-btn @click="cancel">Cancel</v-btn>
            <v-btn
              :color="okColor"
              :disabled="(isPristine && !allowPristine) || (valid ? !valid(model.value as T) : false)"
              @click="save"
            >{{ okText }}</v-btn>
          </v-card-actions>
        </template>
      </v-confirm-edit>
    </v-card>
  </v-menu>
</template>

<style scoped>
/* A gap between inputs, now that they keep no room for messages. */
.editor-body :deep(.v-input) {
  margin-bottom: 12px;
}
/* The classic page's small type, not Vuetify's large card title. */
.editor-title {
  font-size: 13px;
  font-weight: bold;
  line-height: 1.4;
  padding-bottom: 0;
}
</style>
