import { defineComponent, h, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAuthStore } from '../stores/auth.js'
import './feedback.css'

export default defineComponent({
  name: 'Feedback',
  setup() {
    const { t } = useI18n()
    const auth = useAuthStore()
    const age = ref('')
    const gender = ref('')
    const feedbackComment = ref('')
    const error = ref('')
    const success = ref('')
    const submitting = ref(false)

    async function submitFeedback(event) {
      event.preventDefault()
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
        const result = await response.json()
        if (!response.ok) throw new Error(result.error || t('feedback.submitError'))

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

    function field(label, control) {
      return h('label', { class: 'feedback-field' }, [
        h('span', { class: 'feedback-label' }, label),
        control
      ])
    }

    return () => h('main', { class: 'app-main feedback-page' }, [
      h('section', { class: 'feedback-card' }, [
        h('h1', { class: 'feedback-title' }, t('feedback.title')),
        h('p', { class: 'feedback-intro' }, t('feedback.intro')),
        h('form', { class: 'feedback-form', onSubmit: submitFeedback }, [
          field(t('feedback.age'), h('input', {
            type: 'number',
            min: 0,
            step: 1,
            inputMode: 'numeric',
            value: age.value,
            'aria-label': t('feedback.age'),
            onInput: event => { age.value = event.target.value }
          })),
          field(t('feedback.gender'), h('input', {
            type: 'text',
            maxlength: 25,
            value: gender.value,
            'aria-label': t('feedback.gender'),
            onInput: event => { gender.value = event.target.value }
          })),
          field(t('feedback.comment'), h('textarea', {
            required: true,
            maxlength: 5000,
            rows: 6,
            value: feedbackComment.value,
            'aria-label': t('feedback.comment'),
            onInput: event => { feedbackComment.value = event.target.value }
          })),
          error.value ? h('p', { class: 'feedback-message feedback-error', role: 'alert' }, error.value) : null,
          success.value ? h('p', { class: 'feedback-message feedback-success', role: 'status' }, success.value) : null,
          h('button', {
            class: 'feedback-submit',
            type: 'submit',
            disabled: submitting.value
          }, submitting.value ? t('feedback.submitting') : t('feedback.submit'))
        ])
      ])
    ])
  }
})
