<script setup>
import { onBeforeUnmount, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import OSMMap from '../components/OSMMap.vue'
import VisitInformation from '../components/VisitInformation.vue'
const { t } = useI18n()
const homepageBackgroundImages = Object.values(import.meta.glob(
  '../images/homepageBackgrounds/*.{jpg,jpeg,png,webp,avif}',
  { eager: true, query: '?url', import: 'default' }
))

if (homepageBackgroundImages.length === 0) {
  throw new Error('No homepage background images found')
}

onMounted(() => {
  const image = homepageBackgroundImages[Math.floor(Math.random() * homepageBackgroundImages.length)]
  document.body.style.setProperty('--homepage-background-image', `url("${image}")`)
  document.body.classList.add('homepage-background')
})

onBeforeUnmount(() => {
  document.body.classList.remove('homepage-background')
  document.body.style.removeProperty('--homepage-background-image')
})
</script>

<template>
  <main class="app-main">
    <section class="content-section" :aria-label="t('app.map')">
      <OSMMap />
    </section>

    <VisitInformation />
  </main>
</template>

<style>
.site-shell {
  min-height: 100vh;
  min-height: 100dvh;
  display: flex;
  flex-direction: column;
}

.app-main {
  display: flex;
  flex-direction: column;
  gap: 20px;
  width: min(calc(100% - 32px), 1600px);
  margin: 20px auto 0;
}

body.homepage-background {
  background-image: var(--homepage-background-image);
  background-position: center;
  background-repeat: no-repeat;
  background-size: cover;
  background-attachment: fixed;
}

.content-section {
  min-width: 0;
}

@media (max-width: 480px) {
  .app-main {
    width: min(calc(100% - 24px), 1600px);
    margin-top: 12px;
  }

}

@media (min-width: 1024px) {
  .app-main {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(280px, 340px);
    align-items: start;
    gap: 24px;
    margin-top: 24px;
  }

}
</style>