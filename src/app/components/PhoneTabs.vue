<script setup lang="ts">
/**
 * Bottom tab bar of every non-studio page on a phone (26.68): the five panels one tap away, wherever the user is.
 * The studio keeps its own tab bar (tools · properties · run · analysis · AI) because it belongs to the canvas;
 * every other page gets this one, so moving between physics, chemistry, the library and the monitor no longer needs
 * the drawer. The active panel takes its identity colour (--panel) from the panel's tone.
 */
import { computed } from 'vue'
import { tl } from '../../i18n'
import { state } from '../store'
import type { ShownPage } from '../store'
import { panels } from '../panels'
import { feedback } from '../../platform/feedback'
import Icon from './Icon.vue'

const items = computed(() => panels())
function go(page: ShownPage) {
  if (state.page === page) return
  feedback.fire('tick', 0.4)
  state.page = page
}
</script>

<template>
  <nav class="ptabs" :aria-label="tl('主要面板')">
    <button
      v-for="p in items" :key="p.page" type="button" class="pt" :class="[`panel-${p.tone}`, { on: state.page === p.page }]"
      :aria-current="state.page === p.page ? 'page' : undefined" :data-ui="`tab-${p.page}`" @click="go(p.page)"
    >
      <span class="ico"><Icon :name="p.icon" :size="21" /></span>
      <span class="lbl">{{ p.label }}</span>
    </button>
  </nav>
</template>

<style scoped>
.ptabs {
  flex: 0 0 auto; position: relative; z-index: 35;
  display: flex; align-items: stretch; gap: 2px;
  padding: 4px 6px calc(4px + env(safe-area-inset-bottom, 0px));
  /* 26.68: solid pane, no backdrop-filter: a blurred bar over a canvas that repaints every frame costs a
     phone tens of milliseconds per frame (measured on the chemistry bench) */
  background: var(--pane);
  border-top: 0.5px solid var(--separator);
  box-shadow: 0 -6px 20px rgba(0, 0, 0, 0.05);
}
.pt {
  flex: 1 1 0; min-width: 0; min-height: 50px;
  display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px;
  border: 0; background: none; color: var(--text-2); font: inherit; font-size: 10.5px; line-height: 1.1;
  border-radius: 14px; cursor: pointer; touch-action: manipulation; -webkit-tap-highlight-color: transparent;
  transition: color var(--dur-fast) ease, transform var(--dur-fast) ease;
}
.pt .ico { width: 42px; height: 26px; border-radius: 999px; display: grid; place-items: center; transition: background var(--dur-fast) ease; }
.pt.on { color: var(--panel, var(--accent)); font-weight: var(--weight-strong); }
.pt.on .ico { background: color-mix(in srgb, var(--panel, var(--accent)) 13%, transparent); }
.pt:active { transform: scale(0.94); }
.pt .lbl { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
/* landscape phone: one row, icons beside labels, lower bar */
@media (orientation: landscape) and (max-height: 520px) {
  .ptabs { padding: 2px 8px calc(2px + env(safe-area-inset-bottom, 0px)); }
  .pt { flex-direction: row; gap: 6px; min-height: 40px; font-size: 11px; }
  .pt .ico { width: 28px; height: 26px; }
}
@media (prefers-reduced-motion: reduce) { .pt { transition: none; } }
</style>
