<script setup lang="ts">
import Rich from './Rich.vue'
/**
 * Classic model templates. Parameters are entered in the display units of the settings (templates take SI,
 * angles in degrees); g starts at the default gravity of the settings.
 */
import { vDialog } from '../focusTrap'
import { tl } from '../../i18n'
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { state, loadScene } from '../store'
import { TEMPLATES } from '../../templates'
import type { TemplateInfo, TemplateParam } from '../../templates'
import { settings } from '../settings'
import { logEvent } from '../trialLog'
import { ask } from '../../platform/ask'
import NumField from './NumField.vue'
import Icon from './Icon.vue'

const DEG = Math.PI / 180

const chosen = ref<TemplateInfo>(TEMPLATES[0])
const values = ref<Record<string, number>>({})
/** 26.68: on a phone the list and the chosen template are two steps — the list first, the parameter form after a tap. */
const phoneMq = typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(max-width: 760px), (max-height: 520px) and (pointer: coarse)') : null
const isPhone = ref(!!phoneMq?.matches)
const onMq = (e: MediaQueryListEvent) => { isPhone.value = e.matches }
phoneMq?.addEventListener?.('change', onMq)
onBeforeUnmount(() => phoneMq?.removeEventListener?.('change', onMq))
const detail = ref(false)
function choose(t: TemplateInfo, open = false) {
  chosen.value = t
  values.value = Object.fromEntries(t.params.map(p => [p.key, p.key === 'g' && p.unit === 'm/s²' ? settings.defaultGravity : p.value]))
  if (open) detail.value = true
}
choose(TEMPLATES[0])
function chooseTap(t: TemplateInfo) { if (isPhone.value) choose(t, true); else choose(t) }
function backToList() { detail.value = false }
watch(() => state.showTemplates, v => { if (v) detail.value = false })
/** Groups in teaching order with their icons (groups not listed here follow in the order the templates define them). */
const GROUPS: Array<[string, string]> = [
  ['直线运动', 'block'], ['力与平衡', 'force'], ['斜面与摩擦', 'incline'], ['传送带', 'conveyor'], ['抛体', 'ball'], ['圆周运动', 'disc'],
  ['万有引力', 'orbit'], ['碰撞', 'ball'], ['动量守恒', 'layers'], ['振动', 'spring'], ['连接体', 'pulley'], ['刚体转动', 'gear'],
  ['空气阻力', 'wind'], ['变力', 'force'], ['电与磁', 'efield'], ['电磁感应', 'compass'], ['流体', 'wave'], ['多体与统计', 'layers']
]
// Keyed by the translated name (the template groups are read in the interface language)
const GROUP_ORDER = GROUPS.map(([g]) => tl(g))
const GROUP_ICON: Record<string, string> = Object.fromEntries(GROUPS.map(([g, icon]) => [tl(g), icon]))
const query = ref('')
const groups = computed(() => {
  const q = query.value.trim()
  const m = new Map<string, TemplateInfo[]>()
  for (const g of GROUP_ORDER) m.set(g, [])
  for (const t of TEMPLATES) {
    if (q && !`${t.name}${t.description}${t.group}`.includes(q)) continue
    const l = m.get(t.group) ?? []
    l.push(t); m.set(t.group, l)
  }
  return [...m.entries()].filter(([, l]) => l.length > 0)
})
// A search that hides the chosen template chooses the first match, so the details always belong to a listed one
watch(groups, gs => {
  const shown = gs.flatMap(([, l]) => l)
  if (shown.length && !shown.some(t => t.id === chosen.value.id)) choose(shown[0])
})
const preview = computed(() => { try { return chosen.value.build(values.value).description } catch (e) { return (e as Error).message } })

/** Template angles are in degrees; the field works in rad (so it follows the angle unit setting). */
const isAngle = (p: TemplateParam) => p.unit === '°'
const fieldValue = (p: TemplateParam) => (isAngle(p) ? values.value[p.key] * DEG : values.value[p.key])
const fieldUnit = (p: TemplateParam) => (isAngle(p) ? 'rad' : p.unit)
const fieldBound = (p: TemplateParam, v: number | undefined) => (v === undefined ? undefined : isAngle(p) ? v * DEG : v)
function setField(p: TemplateParam, v: number) { values.value[p.key] = isAngle(p) ? Number((v / DEG).toPrecision(14)) : v }

async function create() {
  if (state.dirty && !(await ask(tl('当前场景有未保存的修改，确定要用模板替换吗？')))) return
  const scene = chosen.value.build(values.value)
  scene.extra = { ...(scene.extra ?? {}), template: { id: chosen.value.id, values: { ...values.value } } }
  loadScene(scene, null)
  logEvent('template.open', { template: chosen.value.id })
  state.showTemplates = false
  detail.value = false
  state.rightTab = 'formula'
}
</script>

<template>
  <div class="dialog-backdrop" @mousedown.self="state.showTemplates = false">
    <div v-dialog="() => (state.showTemplates = false)" class="dialog" role="dialog" :aria-label="tl('模板')">
      <div class="dialog-header"><Icon name="template" :size="18" />{{ tl('经典模型模板') }}<span class="spacer" /><button class="btn icon ghost" @click="state.showTemplates = false"><Icon name="close" /></button></div>
      <div class="dialog-body gallery" :class="{ detail: detail }">
        <nav>
          <input v-model="query" class="field search" :placeholder="tl('搜索模板…')" :aria-label="tl('搜索模板')" />
          <div v-if="!groups.length" class="tiny muted none">{{ tl('没有匹配的模板。') }}</div>
          <template v-for="[g, list] in groups" :key="g">
            <div class="tiny muted gname"><Icon :name="GROUP_ICON[g] ?? 'template'" :size="13" />{{ g }}<span class="count">{{ list.length }}</span></div>
            <button v-for="t in list" :key="t.id" class="titem" :data-template="t.id" :class="{ on: chosen.id === t.id }" @click="chooseTap(t)">
              <span>{{ t.name }}</span><span class="tiny muted"><Rich :text="t.description" /></span>
            </button>
          </template>
        </nav>
        <section>
          <button type="button" class="btn ghost back" data-ui="template-back" @click="backToList"><Icon name="chevron" :size="14" />{{ tl('返回模板列表') }}</button>
          <h3>{{ chosen.name }}</h3>
          <p class="small muted">{{ preview }}</p>
          <div class="group">
            <div v-for="p in chosen.params" :key="p.key" class="row">
              <label>{{ p.label }}</label>
              <NumField class="grow" :model-value="fieldValue(p)" :unit="fieldUnit(p)" :min="fieldBound(p, p.min)" :max="fieldBound(p, p.max)" :step="isAngle(p) ? undefined : p.step" @update:model-value="v => setField(p, v)" />
            </div>
          </div>
          <p class="tiny muted">{{ tl('创建后所有物体、连接件和参数都可以继续编辑。数值按“设置 › 单位与数值”显示，场景内部一律使用国际单位。g 的初值取自“设置 › 通用 › 新场景的重力加速度”。') }}</p>
        </section>
      </div>
      <div class="dialog-footer">
        <button class="btn embed-hide" @click="state.showTemplates = false">{{ tl('取消') }}</button>
        <button class="btn primary" @click="create">{{ tl('创建场景') }}</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.gallery { display: grid; grid-template-columns: 260px 1fr; gap: 16px; min-height: 420px; }
nav { overflow: auto; max-height: 60vh; padding-right: 4px; }
.gname { margin: 12px 4px 4px; font-weight: 600; display: flex; align-items: center; gap: 6px; }
.gname .count { margin-left: auto; font-weight: 500; font-family: var(--font-mono); }
.search { width: 100%; margin: 0 0 4px; position: sticky; top: 0; z-index: 1; }
.none { padding: 12px 6px; }
.titem { display: flex; flex-direction: column; align-items: flex-start; width: 100%; border: 0; background: transparent; border-radius: 8px; padding: 6px 8px; cursor: pointer; text-align: left; gap: 1px; }
.titem:hover { background: var(--hover); }
.titem.on { background: var(--accent-soft); }
.titem.on > span:first-child { color: var(--accent); font-weight: 600; }
h3 { margin: 4px 0 4px; font-size: calc(17px * var(--zoom)); }
.row > label { width: 150px; }
.row > .grow { max-width: 380px; }
.back { display: none; }
/* Phones (26.68): two steps — a searchable list, then the chosen template with its parameter form and a back button.
   The form no longer sits jammed under the list, and the footer stays reachable above the bottom bar. */
@media (max-width: 760px), (max-height: 520px) and (pointer: coarse) {
  .gallery { display: flex; flex-direction: column; grid-template-columns: none; gap: 0; min-height: 0; flex: 1 1 0; overflow: hidden; }
  nav { flex: 1 1 auto; min-height: 0; max-height: none; overflow-y: auto; padding: 2px 2px 14px; }
  nav .search { position: sticky; top: 0; z-index: 2; height: 44px; margin: 0 0 4px; padding: 0 12px; background: var(--pane); font-size: 15px; }
  .gname { position: sticky; top: 44px; z-index: 1; margin: 4px 0 2px; padding: 8px 6px 6px; background: var(--pane); font-size: 11px; letter-spacing: 0.05em; text-transform: uppercase; }
  .titem { min-height: 58px; padding: 10px 10px; border-radius: 12px; gap: 2px; }
  .titem > span:first-child { font-size: 15px; font-weight: var(--weight-medium); }
  .titem > span:last-child { display: -webkit-box; -webkit-line-clamp: 1; -webkit-box-orient: vertical; overflow: hidden; }
  .gallery:not(.detail) section { display: none; }
  .gallery.detail nav { display: none; }
  section { flex: 1 1 auto; min-height: 0; overflow-y: auto; padding: 0 2px 18px; }
  .back { display: inline-flex; margin: 0 0 8px -4px; min-height: 44px; padding: 0 6px; color: var(--accent); font-weight: var(--weight-medium); }
  .back :deep(.icon) { transform: rotate(90deg); }
  h3 { margin: 0 0 4px; font-size: calc(20px * var(--zoom)); line-height: 1.2; }
  .row { flex-wrap: wrap; row-gap: 4px; align-items: center; margin-bottom: 6px; }
  .row > label { width: 100%; color: var(--text-2); font-size: var(--type-small); }
  .row > .grow, .row > :deep(.field), .row > :deep(.numfield) { flex: 1 1 100%; max-width: 100%; min-height: 44px; }
  .dialog-footer { display: none; padding: 8px 12px calc(8px + env(safe-area-inset-bottom, 0px)); gap: 8px; }
  .gallery.detail ~ .dialog-footer { display: flex; }
  .dialog-footer .btn { min-height: 44px; }
  .dialog-footer .btn.primary { flex: 1 1 auto; justify-content: center; }
}
</style>
