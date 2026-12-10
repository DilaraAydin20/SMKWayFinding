<script setup>
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAuthStore } from '../stores/auth.js'

const { t } = useI18n()
const auth = useAuthStore()
const age = ref('')
const gender = ref('')
const feedbackComment = ref('')
const error = ref('')
const success = ref('')
const submitting = ref(false)

async function submitFeedback() {
  error.value = ''
  success.value = ''

  const comment = feedbackComment.value.trim()
  if (!comment) {
    error.value = t('feedback.commentRequired')
    return
  }

  submitting.value = true
  try {
    const headers = { 'Content-Type': 'application/json' }
    if (auth.token) headers.Authorization = `Bearer ${auth.token}`

    const response = await fetch('/api/feedback', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        age: age.value === '' ? null : Number(age.value),
        gender: gender.value.trim() || null,
        feedback_comment: comment
      })
    })
    const responseText = await response.text()
    let result
    try {
      result = responseText.trim() ? JSON.parse(responseText) : null
    } catch {
      throw new Error(t('feedback.submitError'))
    }

    if (!response.ok) throw new Error(result?.error || t('feedback.submitError'))
    if (!result || typeof result.message !== 'string') {
      throw new Error(t('feedback.submitError'))
    }

    age.value = ''
    gender.value = ''
    feedbackComment.value = ''
    success.value = t('feedback.submitSuccess')
  } catch (err) {
    error.value = err.message || t('feedback.submitError')
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <main class="app-main feedback-page">
    <section class="feedback-card">
      <h1 class="feedback-title">{{ t('feedback.title') }}</h1>
      <p class="feedback-intro">{{ t('feedback.intro') }}</p>

      <form class="feedback-form" @submit.prevent="submitFeedback">
        <label class="feedback-field">
          <span class="feedback-label">{{ t('feedback.age') }}</span>
          <input
            v-model="age"
            type="number"
            min="0"
            step="1"
            inputmode="numeric"
            :aria-label="t('feedback.age')"
          />
        </label>

        <label class="feedback-field">
          <span class="feedback-label">{{ t('feedback.gender') }}</span>
          <input
            v-model="gender"
            type="text"
            maxlength="25"
            :aria-label="t('feedback.gender')"
          />
        </label>

        <label class="feedback-field">
          <span class="feedback-label">{{ t('feedback.comment') }}</span>
          <textarea
            v-model="feedbackComment"
            required
            maxlength="5000"
            rows="6"
            :aria-label="t('feedback.comment')"
          ></textarea>
        </label>

        <p v-if="error" class="feedback-message feedback-error" role="alert">{{ error }}</p>
        <p v-if="success" class="feedback-message feedback-success" role="status">{{ success }}</p>

        <button class="feedback-submit" type="submit" :disabled="submitting">
          {{ submitting ? t('feedback.submitting') : t('feedback.submit') }}
        </button>
      </form>
    </section>
  </main>
</template>

<style scoped>
.feedback-page {
  display: block;
}

.feedback-card {
  width: min(100%, 640px);
  margin: 24px auto;
  padding: 28px;
  border: 1px solid var(--smk-line);
  background: var(--smk-paper);
}

.feedback-title {
  margin: 0 0 8px;
  color: var(--smk-ink);
}

.feedback-intro {
  margin: 0 0 24px;
  color: var(--smk-muted);
}

.feedback-form {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.feedback-field {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.feedback-label {
  color: var(--smk-ink);
  font-size: 0.9rem;
  font-weight: 600;
}

.feedback-field input,
.feedback-field textarea {
  width: 100%;
  min-height: 44px;
  padding: 10px 12px;
  border: 1px solid var(--smk-line);
  border-radius: 0;
  background: var(--smk-paper);
  color: var(--smk-ink);
  font: inherit;
}

.feedback-field textarea {
  resize: vertical;
}

.feedback-field input:focus,
.feedback-field textarea:focus {
  outline: 2px solid var(--smk-ink);
  outline-offset: 2px;
}

.feedback-message {
  margin: 0;
  padding: 10px 12px;
  background: var(--smk-surface);
  color: var(--smk-ink);
}

.feedback-error {
  border-left: 3px solid #a00000;
}

.feedback-success {
  border-left: 3px solid var(--smk-ink);
}

.feedback-submit {
  min-height: 44px;
  padding: 10px 16px;
  border: 1px solid var(--smk-ink);
  background: var(--smk-ink);
  color: var(--smk-paper);
  font: inherit;
  font-weight: 600;
  cursor: pointer;
}

.feedback-submit:disabled {
  cursor: wait;
  opacity: 0.7;
}

@media (max-width: 480px) {
  .feedback-card {
    margin: 12px auto;
    padding: 20px;
  }
}
</style>
