import { DAY, priority } from './srs'
import { state } from './store'
import type { Word } from './types'

/**
 * 学习队列：到期优先 + 动态新词比例。
 *
 * 三类词：
 * 1. 到期词（due <= now）：按优先级排序（逾期天数 + 错误次数），有多少排多少
 * 2. 新词：数量随到期词多少动态调整 —— 到期多就少给，到期少就多给
 * 3. 提前复习（未到期）：只补空缺，最多 8 个，且必须是「最快到期」的
 *
 * 新词公式：ideal = clamp(round(24 × (1 - min(1, due/40))), 4, 24)
 *   due=0  -> 24 张新词
 *   due=10 -> 18
 *   due=20 -> 12
 *   due=40+-> 4
 * 另外受「每日新词硬上限」约束（DAILY_NEW_CAP），避免某天狂刷导致后面欠债爆炸。
 */

/** 一天最多学多少新词（硬天花板） */
const DAILY_NEW_CAP = 30
/** 到期词达到这个数量时，新词降到最低 */
const FULL_LOAD = 40
/** 完全不忙时给多少新词 */
const NEW_MAX = 24
/** 再忙也至少给几个新词，保证每天有新鲜感 */
const NEW_MIN = 4
/** 提前复习最多补几张 */
const AHEAD_CAP = 8

function shuffle<T>(arr: T[]): T[] {
  const a = arr.slice()
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

/** 根据到期词数量算这一轮该给多少新词 */
export function newTargetFor(dueCount: number): number {
  const load = Math.min(1, dueCount / FULL_LOAD)
  return Math.round(NEW_MAX - (NEW_MAX - NEW_MIN) * load)
}

export interface QueueOptions {
  /** 额外追加的新词（「再来 10 个新词」用） */
  extraNew?: number
  /** 忽略每日上限：单词本复习自己的词条时用 */
  ignoreCaps?: boolean
}

/**
 * @param source 候选词（首页传当前单词书，单词本传自建词）
 * @param limit  这一组最多几张
 */
export function pickQueue(source: Word[], limit = 60, opts: QueueOptions = {}): Word[] {
  const now = Date.now()
  const today = new Date()
  const todayKey = `${today.getFullYear()}-${`${today.getMonth() + 1}`.padStart(2, '0')}-${`${today.getDate()}`.padStart(2, '0')}`

  const due: { w: Word; score: number }[] = []
  const ahead: { w: Word; dueAt: number }[] = []
  const fresh: Word[] = []

  for (const w of source) {
    const s = state.srs[w.id]
    if (!s || s.seen === 0) {
      fresh.push(w)
      continue
    }
    if (s.due <= now) due.push({ w, score: priority(s, now) })
    else ahead.push({ w, dueAt: s.due })
  }

  // ① 到期词：优先级高的先来；同分随机
  due.sort((a, b) => b.score - a.score || Math.random() - 0.5)
  const dueWords = due.slice(0, limit).map((x) => x.w)

  // ② 新词：动态数量（到期多就少给），再受每日硬上限约束
  const stayedToday = state.newSeenDate === todayKey ? state.newSeen : 0
  const dailyLeft = Math.max(0, DAILY_NEW_CAP - stayedToday)
  let newTake: number
  if (opts.ignoreCaps) {
    newTake = fresh.length
  } else {
    const ideal = newTargetFor(dueWords.length) + (opts.extraNew ?? 0)
    newTake = Math.min(ideal, dailyLeft, fresh.length)
  }
  const freshPick = shuffle(fresh).slice(0, Math.max(0, newTake))

  // ③ 提前复习：只用来补空缺，最多 8 张，取最快到期的
  let aheadWords: Word[] = []
  if (!opts.ignoreCaps) {
    const gap = Math.max(0, limit - dueWords.length - freshPick.length)
    const aheadTake = Math.min(AHEAD_CAP, gap)
    ahead.sort((a, b) => a.dueAt - b.dueAt)
    aheadWords = ahead.slice(0, Math.max(0, aheadTake)).map((x) => x.w)
  }

  // ④ 交错：按比例把新词插进到期词里，不会一上来连考一串新词
  const out: Word[] = []
  if (freshPick.length === 0) {
    out.push(...dueWords)
  } else if (dueWords.length === 0) {
    out.push(...freshPick)
  } else {
    const step = Math.max(1, Math.floor(dueWords.length / freshPick.length))
    let f = 0
    dueWords.forEach((w, i) => {
      out.push(w)
      if ((i + 1) % step === 0 && f < freshPick.length) out.push(freshPick[f++])
    })
    while (f < freshPick.length) out.push(freshPick[f++])
  }

  out.push(...aheadWords)
  return out.slice(0, limit)
}
