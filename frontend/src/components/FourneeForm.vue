<script setup lang="ts">
import { computed } from 'vue'
import { isHexColor, MIXES_BY_LAYOUT, type FourneeDraft, type FourneeField } from '@/utils/fournee'
import FormField from './FormField.vue'
import FourneeMixPicker from './FourneeMixPicker.vue'

/** Les champs d'une fournée. Les longueurs sont celles que l'API accepte. */
defineProps<{
  errors: Partial<Record<FourneeField, string>>
  /** Après la première publication, le numéro est dans l'adresse du flux. */
  frozenNumber: boolean
  disabled: boolean
  /** Ce qui mérite l'attention sous les dates, sans rien empêcher. */
  warnings: { id: string; text: string }[]
}>()
const draft = defineModel<FourneeDraft>({ required: true })

/** Un champ vidé n'est pas le numéro zéro. */
const number = computed<number | ''>({
  get: () => (Number.isNaN(draft.value.number) ? '' : draft.value.number),
  set: (value) => (draft.value.number = value === '' ? NaN : value),
})

const segment =
  'min-h-11 flex-1 border border-black bg-white px-2 py-2 [&+&]:border-l-0 aria-pressed:bg-black aria-pressed:font-bold aria-pressed:text-white'
const legend = 'pr-3 font-display text-lg font-bold'
const group = 'mb-7 min-w-0 border-t-2 border-black pt-3'
</script>

<template>
  <fieldset :disabled="disabled" class="min-w-0">
    <fieldset :class="group">
      <legend :class="legend">Le propos</legend>
      <div class="grid grid-cols-2 gap-3.5">
        <FormField
          id="fournee-number"
          v-slot="{ control }"
          label="Numéro"
          :hint="frozenNumber ? 'Figé : des abonnés suivent ce flux.' : undefined"
          :error="errors.number"
        >
          <input
            v-bind="control"
            v-model="number"
            type="number"
            min="1"
            max="9999"
            :disabled="frozenNumber"
            class="disabled:opacity-60"
          />
        </FormField>
        <FormField
          id="fournee-curator"
          v-slot="{ control }"
          label="Choisie par"
          :error="errors.curator"
        >
          <input v-bind="control" v-model="draft.curator" type="text" maxlength="50" />
        </FormField>
        <FormField
          id="fournee-title"
          v-slot="{ control }"
          label="Titre, trois mots au mieux"
          :error="errors.title"
          class="col-span-2"
        >
          <input v-bind="control" v-model="draft.title" type="text" maxlength="80" />
        </FormField>
        <FormField
          id="fournee-intro"
          v-slot="{ control }"
          label="Texte, trois phrases"
          :error="errors.intro"
          class="col-span-2"
        >
          <textarea v-bind="control" v-model="draft.intro" rows="4" maxlength="600" />
        </FormField>
      </div>
    </fieldset>

    <fieldset :class="group">
      <legend :class="legend">Les mix</legend>
      <FourneeMixPicker
        v-model="draft.mixes"
        :expected="MIXES_BY_LAYOUT[draft.layout]"
        :error="errors.mixIds"
      />
    </fieldset>

    <fieldset :class="group">
      <legend :class="legend">L'allure</legend>
      <div class="grid grid-cols-2 gap-3.5">
        <div class="col-span-2" role="group" aria-labelledby="fournee-layout">
          <span id="fournee-layout" class="mb-1 block text-sm text-tambouille-muted">
            Gabarit
          </span>
          <div class="flex">
            <button
              v-for="{ value, label } in [
                { value: 'large', label: 'Large · 4 mix' },
                { value: 'tall', label: 'Haut · 5 mix' },
              ] as const"
              :key="value"
              type="button"
              :aria-pressed="draft.layout === value"
              :class="segment"
              @click="draft.layout = value"
            >
              {{ label }}
            </button>
          </div>
        </div>
        <FormField id="fournee-color" v-slot="{ control }" label="Couleur" :error="errors.color">
          <div class="flex">
            <input
              type="color"
              aria-label="Choisir la couleur"
              :value="isHexColor(draft.color) ? draft.color : '#000000'"
              class="h-auto w-13 shrink-0 cursor-pointer border border-r-0 border-black bg-white p-1"
              @input="draft.color = ($event.target as HTMLInputElement).value"
            />
            <input
              v-bind="control"
              v-model.trim="draft.color"
              type="text"
              maxlength="7"
              spellcheck="false"
              autocomplete="off"
              class="min-w-0"
            />
          </div>
        </FormField>
        <div role="group" aria-labelledby="fournee-inverted">
          <span id="fournee-inverted" class="mb-1 block text-sm text-tambouille-muted"> Fond </span>
          <div class="flex">
            <button
              v-for="{ value, label } in [
                { value: false, label: 'Clair' },
                { value: true, label: 'Noir' },
              ]"
              :key="label"
              type="button"
              :aria-pressed="(draft.inverted ?? false) === value"
              :class="segment"
              @click="draft.inverted = value"
            >
              {{ label }}
            </button>
          </div>
        </div>
      </div>
    </fieldset>

    <fieldset :class="group">
      <legend :class="legend">Les dates</legend>
      <div class="grid grid-cols-2 gap-3.5">
        <FormField id="fournee-startsOn" v-slot="{ control }" label="Du" :error="errors.startsOn">
          <input v-bind="control" v-model="draft.startsOn" type="date" min="2000-01-01" />
        </FormField>
        <FormField
          id="fournee-endsOn"
          v-slot="{ control }"
          label="Au, inclus"
          :error="errors.endsOn"
        >
          <input v-bind="control" v-model="draft.endsOn" type="date" min="2000-01-01" />
        </FormField>
        <FormField
          id="fournee-period"
          v-slot="{ control }"
          label="Période affichée"
          :error="errors.period"
          class="col-span-2"
        >
          <input v-bind="control" v-model="draft.period" type="text" maxlength="60" />
        </FormField>
      </div>
      <div aria-live="polite">
        <p
          v-for="{ id, text } in warnings"
          :key="id"
          data-overlap
          class="mt-3 bg-tambouille-jaune px-3 py-2.5"
        >
          {{ text }}
        </p>
      </div>
    </fieldset>
  </fieldset>
</template>
