<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import SwipeCard from '../components/SwipeCard.vue'
import { activeBook, activePool, recordGrade, state, stats, todayCount } from '../core/store'
import { pickQueue } from '../core/queue'
import { GRADUATED_STAGE } from '../core/srs'
import type { Grade, Word } from '../core/types'

const emit = defineEmits<{ (e: 'open-books'): void }>()

const queue = ref<Word[]>([])
const idx = ref(0)
const side = ref<'en' | 'zh'>('en')

const current = computed(() => queue.value[idx.value] ?? null)
const pct = computed(() => Math.min(100, Math.round((todayCount.value / state.goal) * 100)))

/** 当前单词书里还有多少没学过的新词 */
const freshLeft = computed(
  () => activePool.value.filter((w) => !state.srs[w.id] || state.srs[w.id].seen === 0).length
)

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

function reload(extra = 0) {
  queue.value = pickQueue(activePool.value, 60, { extraNew: extra })
  idx.value = 0
  rollSide()
  persist()
}

onMounted(() => {
  // 有上次的进度就接着看，不重新抽词
  if (!restore()) reload()
})

watch([idx, side], persist)

// 换单词书 -> 重新抽词
watch(
  () => state.bookId,
  () => reload()
)

function onGrade(r: Grade) {
  const w = current.value
  if (!w) return
  recordGrade(w.id, r)

  // 学习阶段（1 分钟 / 10 分钟）的词，在本轮里再考一次：
  // 插到后面第 4~6 张，模拟艾宾浩斯曲线开头的重复
  const s = state.srs[w.id]
  if (s && (s.stage ?? 0) < GRADUATED_STAGE) {
    const pos = Math.min(queue.value.length, idx.value + 1 + 4 + Math.floor(Math.random() * 3))
    queue.value.splice(pos, 0, w)
  }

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
      <template v-if="freshLeft > 0">
        <b>这一组学完了</b>
        还剩 {{ freshLeft }} 个新词可以学<br />
        今天已认识 {{ todayCount }} / {{ state.goal }} 个
        <div style="margin-top: 16px">
          <button class="btn" type="button" @click="reload(10)">继续学 10 个新词</button>
        </div>
        <div style="margin-top: 8px; font-size: 12px; opacity: 0.65">
          没有每日上限，想学多少就点多少次
        </div>
      </template>
      <template v-else>
        <b>这本书都学过了</b>
        可以换一本单词书，或者等复习到期再来<br />
        今天已认识 {{ todayCount }} 个
        <div style="margin-top: 16px">
          <button class="btn" type="button" @click="emit('open-books')">换个单词书</button>
        </div>
      </template>
    </div>
  </div>

  <div class="hint-row">
    <span class="side"><i class="dot yes" /> 左滑 · 认识</span>
    <span class="side"><i class="dot no" /> 右滑 · 不认识（进错题本）</span>
  </div>
</template>
