import { priority } from './srs'
import { state } from './store'
import type { Word } from './types'

/**
 * 学习队列（v3）：
 *
 * 一批 = 50 张（可调），由三部分组成：
 * 1. 到期词：按优先级排序（逾期天数 + 错误次数），优先占位
 * 2. 新词：数量随到期词动态调整 —— 复习多时少给，复习少时多给
 * 3. 补位词：复习词不够 50 张时，按「权重高的优先，其次最快到期」补满
 *
 * 新词数量：newTarget = round(30 - 18 × min(1, due/40))
 *   到期 0   -> 30 个新词
 *   到期 20  -> 21
 *   到期 40+ -> 12
 *
 * 没有每日上限；想多学就点「继续学 10 个新词」，在当批目标上叠加。
 */

/** 完全不忙时给多少新词 */
const NEW_HIGH = 30
/** 到期词堆积时给多少新词（保底，不是 0） */
const NEW_LOW = 12
/** 到期词达到这个数量时，新词降到最低 */
const FULL_LOAD = 40
/** 补位词只取这么多天内到期的 */
const AHEAD_WINDOW = 3 * 24 * 60 * 60 * 1000

function shuffle<T>(arr: T[]): T[] {
  const a = arr.slice()
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

/** 根据到期词数量算这一批给多少新词 */
export function newTargetFor(dueCount: number): number {
  const load = Math.min(1, dueCount / FULL_LOAD)
  return Math.round(NEW_HIGH - (NEW_HIGH - NEW_LOW) * load)
}

export interface QueueOptions {
  /** 额外追加的新词（「继续学 10 个新词」用） */
  extraNew?: number
  /** 忽略新词公式：单词本复习自己的词条时用，全部进队列 */
  ignoreCaps?: boolean
}

/**
 * @param source 候选词（首页传当前单词书，单词本传自建词）
 * @param limit  这一批最多几张，默认 60
 */
export function pickQueue(source: Word[], limit = 60, opts: QueueOptions = {}): Word[] {
  const now = Date.now()

  const due: Word[] = []
  const ahead: Word[] = []
  const fresh: Word[] = []

  for (const w of source) {
    const s = state.srs[w.id]
    if (!s || s.seen === 0) {
      fresh.push(w)
      continue
    }
    if (s.due <= now) due.push(w)
    // 补位只考虑「3 天内会到期」的，太远的提前刷没有意义
    else if (s.due - now <= AHEAD_WINDOW) ahead.push(w)
  }

  // ① 先按「到期总数」定新词数量，再把剩下的位置分给到期词
  const newTake = opts.ignoreCaps
    ? fresh.length
    : Math.min(newTargetFor(due.length) + (opts.extraNew ?? 0), fresh.length)

  // ② 到期词：优先级高的先来（逾期 + 错误次数），同分随机
  due.sort((a, b) => priority(state.srs[b.id], now) - priority(state.srs[a.id], now) || Math.random() - 0.5)
  const dueCap = Math.max(0, limit - newTake)
  const dueWords = due.slice(0, dueCap)

  // ③ 新词：随机抽
  const freshPick = shuffle(fresh).slice(0, Math.max(0, newTake))

  // ④ 补位：复习词不够时，权重高的优先，其次最快到期
  const room = Math.max(0, limit - dueWords.length - freshPick.length)
  ahead.sort(
    (a, b) =>
      priority(state.srs[b.id], now) - priority(state.srs[a.id], now) ||
      (state.srs[a.id]?.due ?? 0) - (state.srs[b.id]?.due ?? 0)
  )
  const aheadWords = ahead.slice(0, room)

  // ⑤ 把新词均匀插进「到期词 + 补位词」里
  const review = [...dueWords, ...aheadWords]
  if (freshPick.length === 0) return review.slice(0, limit)
  if (review.length === 0) return freshPick.slice(0, limit)

  const out: Word[] = []
  const step = Math.max(1, Math.floor(review.length / freshPick.length))
  let f = 0
  review.forEach((w, i) => {
    out.push(w)
    if ((i + 1) % step === 0 && f < freshPick.length) out.push(freshPick[f++])
  })
  while (f < freshPick.length) out.push(freshPick[f++])

  return out.slice(0, limit)
}
