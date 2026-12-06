<script setup lang="ts">
import { BOOKS, bookWords } from '../core/books'
import { pool, setBook, state } from '../core/store'

const emit = defineEmits<{ (e: 'close'): void }>()

function countOf(id: string): number {
  const b = BOOKS.find((x) => x.id === id)
  return b ? bookWords(b, pool.value).length : 0
}

function pick(id: string) {
  setBook(id)
  emit('close')
}
</script>

<template>
  <div class="mask" @click.self="emit('close')">
    <div class="sheet">
      <div class="sheet-head">
        <h3>单词书</h3>
        <button class="sheet-close" type="button" aria-label="关闭" @click="emit('close')">✕</button>
      </div>

      <div
        v-for="b in BOOKS"
        :key="b.id"
        class="book-item"
        :class="{ on: state.bookId === b.id }"
        @click="pick(b.id)"
      >
        <div class="meta">
          <b>{{ b.name }}</b>
          <small>{{ b.desc }}</small>
        </div>
        <span class="book-num">{{ countOf(b.id) }}</span>
      </div>

      <p class="rules">
        <b>高频书是算出来的，不是抄来的</b>：用词库自带的语料词频排名（COCA 的 frq / BNC）
        对考试范围内的词排序，取最常出现的前 500 个。阈值可在
        <code>src/core/books.ts</code> 里改。
      </p>

      <button class="btn sheet-ok" type="button" @click="emit('close')">关闭</button>
    </div>
  </div>
</template>
