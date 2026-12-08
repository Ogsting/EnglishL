<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import SwipeCard from '../components/SwipeCard.vue'
import { activeBook, activePool, recordGrade, state, stats, todayCount } from '../core/store'
import { pickQueue } from '../core/queue'
import type { Grade, Word } from '../core/types'

const emit = defineEmits<{ (e: 'open-books'): void }>()

const queue = ref<Word[]>([])
const idx = ref(0)
const side = ref<'en' | 'zh'>('en')
/** 用来让「到期数」随时间自动刷新（每 30 秒） */
const tick = ref(Date.now())

const current = computed(() => queue.value[idx.value] ?? null)
const pct = computed(() => Math.min(100, Math.round((todayCount.value / state.goal) * 100)))

/** 当前单词书里还有多少没学过的新词 */
const freshLeft = computed(
  () => activePool.value.filter((w) => !state.srs[w.id] || state.srs[w.id].seen === 0).length
)

/** 此刻已经到期、可以复习的词数（答题期间会随时间增长） */
const dueNow = computed(() => {
  const now = tick.value
  void now // 依赖 tick 触发重算
  return activePool.value.filter((w) => {
    const s = state.srs[w.id]
    return !!s && s.seen > 0 && s.due <= now
  }).length
})

function rollSide() {
  side.value = Math.random() < 0.5 ? 'en' : 'zh'
}

/** 把当前进度写进 store，切 Tab / 重启后能回到同一张卡 */
function persist() {
  state.session.home = {
    queue: queue.value.map((w) => w.id),
    idx: idx.value,
    side: side.value
  }
}

/** 从 store 恢复上一张卡；没有或词已不存在则返回 false */
function restore(): boolean {
  const s = state.session.home
  if (!s || !s.queue?.length) return false
  const map = new Map(activePool.value.map((w) => [w.id, w]))
  const q = s.queue.map((id) => map.get(id)).filter((w): w is Word => !!w)
  if (!q.length) return false
  queue.value = q
  idx.value = Math.min(s.idx ?? 0, q.length)
  side.value = s.side ?? 'en'
  return true
}

function reload() {
  queue.value = pickQueue(activePool.value, 60)
  idx.value = 0
  tick.value = Date.now()
  rollSide()
  persist()
}

let tickTimer: number | undefined
onMounted(() => {
  if (!restore()) reload()
  tickTimer = window.setInterval(() => {
    tick.value = Date.now()
  }, 30000)
})
onBeforeUnmount(() => window.clearInterval(tickTimer))

watch([idx, side], persist)

// 换单词书 -> 重新抽词
watch(
  () => state.bookId,
  () => reload()
)

/**
 * 答题结算：只记录记忆状态，不往队列里插牌。
 * 答错的词会在 5 分钟 / 30 分钟后到期，等下一组时自然出现。
 */
function onGrade(r: Grade) {
  const w = current.value
  if (!w) return
  recordGrade(w.id, r)
  idx.value += 1
  rollSide()
}
</script>

<template>
  <div class="view-head">
    <div class="view-title">
      <b>今日复习 <i>{{ todayCount }}</i>/{{ state.goal }}</b>
      <span>待复习 {{ stats.dueToday }} · 已学 {{ stats.learned }}</span>
    </div>
    <div class="bar"><i :style="{ width: pct + '%' }" /></div>

    <div class="book-row">
      <button class="book-chip" type="button" @click="emit('open-books')">
        <span class="book-name">{{ activeBook.name }}</span>
        <span class="book-count">{{ activePool.length }} 词</span>
        <span class="book-arrow">▾</span>
      </button>
    </div>
  </div>

  <div class="stage">
    <div v-if="current" class="stack">
      <div class="ghost g2" />
      <div class="ghost g1" />
      <SwipeCard :key="current.id + '#' + idx" :word="current" :side="side" @grade="onGrade" />
    </div>

    <div v-else class="empty">
      <b>这一组学完了</b>
      已有 <b>{{ dueNow }}</b> 个词到期可复习 · 还剩 {{ freshLeft }} 个新词<br />
      今天已认识 {{ todayCount }} / {{ state.goal }} 个
      <div style="margin-top: 16px">
        <button class="btn" type="button" @click="reload()">
          {{ dueNow > 0 ? `继续复习 ${dueNow} 个到期词` : '再学一组' }}
        </button>
      </div>
      <div style="margin-top: 8px; font-size: 12px; opacity: 0.65">
        {{ dueNow > 0 ? '答错的词会在 5 / 30 分钟后陆续到期' : '没有每日上限，想学多少就点多少次' }}
      </div>
    </div>
  </div>

  <div class="hint-row">
    <span class="side"><i class="dot yes" /> 左滑 · 认识</span>
    <span class="side"><i class="dot no" /> 右滑 · 不认识（进错题本）</span>
  </div>
</template>
