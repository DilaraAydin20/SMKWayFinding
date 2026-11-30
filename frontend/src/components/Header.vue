<script>
import { computed, onBeforeUnmount, onMounted, nextTick, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { languageOptions, setLanguage } from '../i18n/index.js'
import { useAuthStore } from '../stores/auth.js'

export default {
  name: 'Header',
  data() {
    return { selectedLanguage: this.$i18n.locale }
  },
  computed: {
    t() {
      return (key) => this.$t(key)
    },
    auth() {
      return useAuthStore()
    },
    languageOptions() {
      return languageOptions
    }
  },
  watch: {
    '$i18n.locale'(value) {
      this.selectedLanguage = value
    }
  },
  methods: {
    updateLanguage(event) {
      setLanguage(event.target.value)
    },
    handleLogout() {
      this.auth.logout()
      this.$router.push('/login')
    }
  }
}
import{
  colorStyleOptions,
  getInitialColorStyle,
  getInitialTheme,
  setColorStyle,
  setTheme
} from '../theme.js'
import logoBlack from '../assets/brand/SMK logo black.png'
import logoWhite from '../assets/brand/SMK logo white.png'

const { locale, t } = useI18n()
const theme = ref(getInitialTheme())
const colorStyle = ref(getInitialColorStyle())
const menuOpen = ref(false)
const paletteMenuOpen = ref(false)
const paletteControl = ref(null)
const paletteTrigger = ref(null)
const selectedColorStyleLabel = computed(() => {
  const option = colorStyleOptions.find(({ value }) => value === colorStyle.value)
  return t((option || colorStyleOptions[0]).label)
})

function updateLanguage(event) {
  setLanguage(event.target.value)
}

function toggleTheme() {
  theme.value = theme.value === 'dark' ? 'light' : 'dark'
  setTheme(theme.value)
}

function closePaletteMenu(restoreFocus = false) {
  if (!paletteMenuOpen.value) return

  paletteMenuOpen.value = false
  if (restoreFocus) nextTick(() => paletteTrigger.value?.focus())
}

function updateColorStyle(value) {
  colorStyle.value = value
  setColorStyle(colorStyle.value)
  closePaletteMenu(true)
}

function closeMenu() {
  menuOpen.value = false
}

function closePopups() {
  closeMenu()
  closePaletteMenu(true)
}

function closePaletteOnOutsideClick(event) {
  if (!paletteControl.value?.contains(event.target)) {
    closePaletteMenu()
  }
}

onMounted(() => document.addEventListener('pointerdown', closePaletteOnOutsideClick))
onBeforeUnmount(() => document.removeEventListener('pointerdown', closePaletteOnOutsideClick))
</script>

<template>
  <header class="app-header" @keydown.esc="closePopups">
    <RouterLink class="brand" to="/" :aria-label="`${t('app.brand')} — ${t('app.map')}`">
      <img
        :src="theme === 'dark' ? logoWhite : logoBlack"
        :alt="`SMK ${t('app.brand')}`"
      />
    </RouterLink>
    <button
      type="button"
      class="menu-toggle"
      :aria-expanded="menuOpen"
      aria-controls="header-menu"
      :aria-label="t(menuOpen ? 'app.closeMenu' : 'app.openMenu')"
      @click="menuOpen = !menuOpen"
    >
      <svg v-if="!menuOpen" aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <path d="M3 6h18M3 12h18M3 18h18" />
      </svg>
      <svg v-else aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <path d="m6 6 12 12M18 6 6 18" />
      </svg>
    </button>
    <div id="header-menu" class="header-menu" :class="{ 'is-open': menuOpen }">
      <nav class="primary-navigation" :aria-label="t('app.navigation')">
        <RouterLink to="/" @click="closeMenu">{{ t('app.map') }}</RouterLink>
        <RouterLink to="/artworks" @click="closeMenu">{{ t('app.artworks') }}</RouterLink>
      </nav>
      <div class="header-utilities">
        <button
          type="button"
          class="theme-toggle"
          :aria-label="t(theme === 'dark' ? 'app.switchToLight' : 'app.switchToDark')"
          :aria-pressed="theme === 'dark'"
          @click="toggleTheme"
        >
          <svg v-if="theme === 'dark'" aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
            <circle cx="12" cy="12" r="4" />
            <path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42" />
          </svg>
          <svg v-else aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
            <path d="M20.5 14.5A8.5 8.5 0 0 1 9.5 3.5 8.5 8.5 0 1 0 20.5 14.5Z" />
          </svg>
        </button>
        <div class="header-selectors">
          <div class="color-style-switcher">
            <div ref="paletteControl" class="palette-control">
              <button
                ref="paletteTrigger"
                type="button"
                class="palette-trigger"
                :aria-label="`${t('app.colorStyle')}: ${selectedColorStyleLabel}`"
                :aria-expanded="paletteMenuOpen"
                aria-controls="header-color-style-options"
                @click="paletteMenuOpen = !paletteMenuOpen"
              >
                <span class="palette-swatch" :data-palette="colorStyle" aria-hidden="true"></span>
                <svg aria-hidden="true" width="14" height="14" viewBox="0 0 16 16" fill="none">
                  <path d="m3 6 5 5 5-5" stroke="currentColor" stroke-width="1.5" />
                </svg>
              </button>
              <div
                v-if="paletteMenuOpen"
                id="header-color-style-options"
                class="palette-menu"
                role="group"
                :aria-label="t('app.colorStyle')"
              >
                <button
                  v-for="option in colorStyleOptions"
                  :key="option.value"
                  type="button"
                  class="palette-option"
                  :data-palette="option.value"
                  :aria-label="t(option.label)"
                  :aria-pressed="colorStyle === option.value"
                  @click="updateColorStyle(option.value)"
                >
                  <span class="palette-swatch" :data-palette="option.value" aria-hidden="true"></span>
                </button>
              </div>
            </div>
          </div>
          <div class="header-actions">
      <label class="language-switcher">
                <select :value="selectedLanguage" @change="updateLanguage" :aria-label="t('app.language')">
                <option v-for="language in languageOptions" :key="language.code" :value="language.code">
                  {{ language.name }}
                </option>
              </select>
            </label>
        </div>
      </div>
    </div>
      <span v-if="auth.isAuthenticated" class="auth-status">
        <button class="btn-auth-link" @click="handleLogout">{{ t('auth.logout') }}</button>
      </span>
      <RouterLink v-else to="/login" class="auth-link">{{ t('auth.login') }}</RouterLink>
    </div>
  </header>
</template>

<style scoped>
.app-header {
  position: sticky;
  top: 0;
  z-index: 1200;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20px;
  min-height: 76px;
  padding: 10px clamp(16px, 4vw, 56px);
  border-bottom: 1px solid var(--smk-line);
  background: var(--smk-paper);
}

.app-header::after {
  position: absolute;
  right: 0;
  bottom: 0;
  left: 0;
  height: 4px;
  background: linear-gradient(
    90deg,
    var(--smk-accent) 0 50%,
    var(--smk-secondary) 50%
  );
  content: "";
}

.brand {
  display: inline-flex;
  align-items: center;
  min-width: 0;
  color: var(--smk-ink);
  text-decoration: none;
}

.brand img {
  display: block;
  width: 86px;
  height: auto;
}

.header-menu,
.header-utilities {
  display: flex;
  align-items: center;
}

.header-menu {
  flex: 1;
  justify-content: space-between;
  gap: 24px;
}

.primary-navigation {
  display: flex;
  align-items: center;
  gap: clamp(14px, 3vw, 32px);
}

.primary-navigation a {
  display: inline-flex;
  align-items: center;
  min-height: 44px;
  color: var(--smk-ink);
  font-size: 0.95rem;
  font-weight: 600;
  text-decoration: none;
  text-underline-offset: 5px;
}

.primary-navigation a:hover {
  color: var(--smk-accent-strong);
  text-decoration: underline;
  text-decoration-color: var(--smk-accent);
  text-decoration-thickness: 2px;
}

.primary-navigation a.router-link-active {
  color: var(--smk-accent-strong);
  text-decoration: underline;
  text-decoration-color: var(--smk-accent);
  text-decoration-thickness: 2px;
}

.header-utilities {
  gap: 14px;
}

.header-selectors {
  display: flex;
  align-items: center;
  gap: 8px;
}

.theme-toggle,
.menu-toggle {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 40px;
  padding: 8px 12px;
  border: 0;
  background: var(--smk-accent-soft);
  color: var(--smk-accent-strong);
  font: inherit;
  font-size: 0.9rem;
  font-weight: 600;
}

.theme-toggle svg,
.menu-toggle svg {
  flex: 0 0 auto;
}

.menu-toggle {
  display: none;
  width: 44px;
  height: 44px;
  padding: 8px;
  background: transparent;
  color: var(--smk-ink);
}

.header-actions {
  display: flex;
  align-items: center;
  gap: 16px;
}

.header-actions {
  display: flex;
  align-items: center;
  gap: 16px;
}

.language-switcher {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  color: var(--smk-muted);
  font-size: 0.85rem;
  font-weight: 600;
}

.color-style-switcher {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  color: var(--smk-muted);
  font-size: 0.85rem;
  font-weight: 600;
}

.palette-control {
  position: relative;
}

.palette-trigger {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-width: 56px;
  min-height: 40px;
  padding: 6px 8px;
  border: 1px solid var(--smk-line);
  border-radius: 0;
  background: var(--smk-surface);
  color: var(--smk-ink);
  font: inherit;
}

.palette-menu {
  position: absolute;
  top: calc(100% + 8px);
  right: 0;
  z-index: 1;
  display: grid;
  grid-template-columns: repeat(4, 40px);
  gap: 6px;
  padding: 8px;
  background: var(--smk-paper);
  box-shadow: 0 8px 20px rgb(0 0 0 / 18%);
}

.palette-option {
  display: grid;
  width: 40px;
  height: 40px;
  place-items: center;
  padding: 0;
  border: 1px solid var(--smk-line);
  border-radius: 0;
  background: transparent;
  color: var(--smk-ink);
}

.palette-option[aria-pressed="true"] .palette-swatch {
  box-shadow: inset 0 0 0 2px var(--smk-paper), 0 0 0 2px var(--smk-accent-strong);
}

.palette-option:focus-visible,
.palette-trigger:focus-visible {
  outline: 2px solid var(--smk-accent-strong);
  outline-offset: 2px;
}

.palette-swatch {
  display: block;
  width: 28px;
  height: 28px;
  border-radius: 50%;
  box-shadow: inset 0 0 0 1px rgb(0 0 0 / 18%);
}

.palette-swatch[data-palette="magenta-green"] {
  background: linear-gradient(90deg, #e600c7 0 50%, #0e9f71 50% 100%);
}

.palette-swatch[data-palette="blue-orange"] {
  background: linear-gradient(90deg, #087fff 0 50%, #e56c25 50% 100%);
}

.palette-swatch[data-palette="purple-yellow"] {
  background: linear-gradient(90deg, #a244b7 0 50%, #e6ca36 50% 100%);
}

.palette-swatch[data-palette="red-teal"] {
  background: linear-gradient(90deg, #e3242b 0 50%, #4b8990 50% 100%);
}

.language-switcher select {
  min-height: 40px;
  padding: 6px 30px 6px 10px;
  font-size: 0.9rem;
  background-color: var(--smk-surface);
}

.auth-status {
  display: inline-flex;
  align-items: center;
}

.btn-auth-link {
  min-height: 40px;
  padding: 6px 12px;
  background: none;
  border: 1px solid var(--smk-line);
  color: var(--smk-ink);
  font-size: 0.85rem;
  font-weight: 600;
  cursor: pointer;
  font-family: inherit;
}

.btn-auth-link:hover {
  background: var(--smk-surface);
}

.auth-link {
  min-height: 40px;
  padding: 6px 12px;
  display: inline-flex;
  align-items: center;
  color: var(--smk-ink);
  font-size: 0.85rem;
  font-weight: 600;
  text-decoration: none;
  border: 1px solid var(--smk-line);
}

.auth-link:hover {
  background: var(--smk-surface);
  text-decoration: underline;
}

.auth-status {
  display: inline-flex;
  align-items: center;
}

.btn-auth-link {
  min-height: 40px;
  padding: 6px 12px;
  background: none;
  border: 1px solid var(--smk-line);
  color: var(--smk-ink);
  font-size: 0.85rem;
  font-weight: 600;
  cursor: pointer;
  font-family: inherit;
}

.btn-auth-link:hover {
  background: var(--smk-surface);
}

.auth-link {
  min-height: 40px;
  padding: 6px 12px;
  display: inline-flex;
  align-items: center;
  color: var(--smk-ink);
  font-size: 0.85rem;
  font-weight: 600;
  text-decoration: none;
  border: 1px solid var(--smk-line);
}

.auth-link:hover {
  background: var(--smk-surface);
  text-decoration: underline;
}

@media (max-width: 820px) {
  .app-header {
    flex-wrap: nowrap;
    gap: 12px;
    min-height: 64px;
    padding: 8px 16px;
  }

  .brand img {
    width: 72px;
  }

  .menu-toggle {
    display: inline-flex;
  }

  .header-menu {
    position: absolute;
    top: 100%;
    right: 0;
    left: 0;
    display: none;
    align-items: stretch;
    flex-direction: column;
    gap: 16px;
    padding: 16px;
    background: var(--smk-paper);
    box-shadow: 0 12px 24px rgb(0 0 0 / 16%);
  }

  .header-menu.is-open {
    display: flex;
  }

  .primary-navigation {
    align-items: stretch;
    flex-direction: column;
    gap: 4px;
  }

  .primary-navigation a {
    min-height: 44px;
    padding: 10px 12px;
    font-size: 1rem;
  }

  .header-utilities {
    align-items: stretch;
    flex-direction: column;
    gap: 10px;
  }

  .header-selectors {
    align-self: flex-start;
  }

  .theme-toggle {
    justify-content: flex-start;
    min-height: 44px;
  }

  .language-switcher {
    margin: 0;
  }

  .color-style-switcher {
    justify-content: center;
  }

  .palette-menu {
    grid-template-columns: 40px;
  }

  .language-switcher select {
    min-height: 44px;
    padding: 8px 30px 8px 10px;
    font-size: 0.95rem;
  }
}

@media (max-width: 360px) {
  .app-header {
    padding-inline: 12px;
  }

  .header-menu {
    padding: 12px;
  }

  .header-actions {
    gap: 8px;
  }

  .header-actions {
    gap: 8px;
  }
}
</style>
