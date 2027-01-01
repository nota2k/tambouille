<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import FormField from '@/components/FormField.vue'
import { apiErrorMessage } from '@/utils/apiError'
import { siteUrl } from '../siteUrl'
import { useAdminSession } from '../useAdminSession'
import AdminHeader from './AdminHeader.vue'

/**
 * L'écran de connexion, dans une fenêtre modale qui occupe tout l'écran. Modale
 * parce qu'elle doit passer devant une fenêtre restée ouverte dans la page, qui
 * rendrait sinon la connexion impossible à atteindre.
 */

const { notice, signIn } = useAdminSession()

const id = ref('')
const password = ref('')
const error = ref('')
const loading = ref(false)
const message = computed(() => error.value || notice.value)

const dialog = ref<HTMLDialogElement | null>(null)
const form = ref<HTMLFormElement | null>(null)

/**
 * Montre la fenêtre. Échap ne la ferme pas ; le geste « retour » d'un téléphone le
 * peut malgré tout, et elle se rouvre alors.
 */
function show() {
  dialog.value?.showModal()
  focusField('admin-login-id')
}

function focusField(name: string) {
  form.value?.querySelector<HTMLInputElement>(`#${name}`)?.focus()
}

onMounted(show)

async function onSubmit() {
  if (loading.value) return
  error.value = ''
  loading.value = true
  try {
    await signIn(id.value.trim(), password.value)
  } catch (err) {
    error.value = apiErrorMessage(
      err,
      'La connexion a échoué. Vérifie ton accès à internet, puis réessaie.',
    )
  } finally {
    loading.value = false
  }
  // Refusé, par l'API ou faute du droit : l'écran est encore là.
  if (message.value) focusField('admin-login-password')
}
</script>

<template>
  <dialog
    ref="dialog"
    aria-labelledby="login-title"
    aria-describedby="login-message"
    class="m-0 h-full max-h-none w-full max-w-none overflow-y-auto border-0 bg-white p-0 text-black"
    @keydown.esc.prevent
    @cancel.prevent
    @close="show"
  >
    <AdminHeader bare />

    <form ref="form" class="mx-auto my-[7vh] max-w-[420px] px-5" @submit.prevent="onSubmit">
      <h1 id="login-title" class="mb-5 text-[34px] leading-[1.1]">Connexion</h1>

      <FormField
        id="admin-login-id"
        v-slot="{ control }"
        label="Email ou nom d'utilisateur"
        class="mb-4"
      >
        <input v-model="id" v-bind="control" type="text" autocomplete="username" required />
      </FormField>

      <FormField id="admin-login-password" v-slot="{ control }" label="Mot de passe" class="mb-4">
        <input
          v-model="password"
          v-bind="control"
          type="password"
          autocomplete="current-password"
          required
        />
      </FormField>

      <p id="login-message" role="alert" class="mb-4 font-bold text-[#b3123f]">
        {{ message }}
      </p>

      <button
        type="submit"
        :aria-disabled="loading"
        class="w-full bg-tambouille-accent-dark px-4 py-3 font-bold text-white hover:bg-black"
      >
        {{ loading ? 'Connexion…' : 'Se connecter' }}
      </button>

      <!-- Un nouvel onglet : une saisie attend peut-être sous cet écran. -->
      <p class="mt-4 text-sm">
        <a
          :href="siteUrl('/mot-de-passe-oublie')"
          target="_blank"
          rel="noopener"
          class="underline hover:text-tambouille-accent-dark"
          >Mot de passe oublié ?<span class="sr-only"> (nouvel onglet)</span></a
        >
      </p>
    </form>
  </dialog>
</template>
