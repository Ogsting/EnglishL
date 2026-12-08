import type { Grade, SrsState } from './types'

export const MINUTE = 60 * 1000
export const DAY = 24 * 60 * MINUTE

/** 间隔封顶：半年 */
const MAX_INTERVAL = 180 * DAY
/** 每次答对，错误次数衰减多少 */
const MISTAKE_DECAY = 0.5
/** 模糊档的间隔倍率：比答对保守，比答错宽松 */
const FUZZY_FACTOR = 1.2
/** 错误次数对排序权重的影响上限（避免错词永远霸榜） */
const MISTAKE_WEIGHT_CAP = 4

/**
 * 学习阶段的步长（stage 1 / 2 / 3）：
 *   1 分钟 → 10 分钟 → 1 天，走完这三步才算「毕业」，之后进入正常的 ×ease 间隔循环。
 * 对应艾宾浩斯曲线开头那几个点，而不是一上来就跳到 1 天。
 */
const LEARN_STEPS = [1 * MINUTE, 10 * MINUTE, DAY]
/** 毕业所需 stage */
export const GRADUATED_STAGE = 3

export function initSrs(id: string, now = Date.now()): SrsState {
  return {
    id,
    ease: 2.5,
    interval: 0,
    due: now,
    mistakes: 0,
    seen: 0,
    stage: 0,
    last: undefined
  }
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

/**
 * 三档评分的间隔变化：
 *
 * - 认识：学习阶段按 1min → 10min → 1天 推进；毕业后 interval × ease
 * - 模糊：学习阶段退回 10 分钟；毕业后 interval × 1.2
 * - 不认识：打回学习阶段第 0 步，1 分钟后再来
 *
 * 每次「认识」把累计错误数衰减 0.5，练熟后排序权重自然回落。
 */
export function grade(
  state: SrsState | undefined,
  id: string,
  result: Grade,
  now = Date.now()
): SrsState {
  const s: SrsState = { ...(state ?? initSrs(id, now)) }
  if (typeof s.stage !== 'number') s.stage = 0

  s.seen += 1
  s.last = now
  const base = s.interval || 0

  if (result === 'unknown') {
    s.mistakes += 1
    s.ease = clamp(s.ease - 0.15, 1.3, 3)

    // 分两档（Anki 的 lapse / relearning）：
    // - 还在学习阶段的新词：打回 1 分钟，立刻重来
    // - 已毕业的老词：回到 10 分钟巩固，不必从零开始
    const wasGraduated = s.stage >= GRADUATED_STAGE
    if (wasGraduated) {
      s.stage = GRADUATED_STAGE - 1 // 2 -> relearning（10 分钟档）
      s.interval = LEARN_STEPS[1]
    } else {
      s.stage = 0
      s.interval = LEARN_STEPS[0]
    }
  } else if (result === 'fuzzy') {
    s.ease = clamp(s.ease - 0.05, 1.3, 3)
    if (s.stage < GRADUATED_STAGE) {
      s.interval = LEARN_STEPS[1] // 学习中：退到 10 分钟
    } else {
      s.interval = Math.min(Math.round(base * FUZZY_FACTOR), MAX_INTERVAL)
    }
  } else {
    // know
    s.mistakes = Math.max(0, s.mistakes - MISTAKE_DECAY)
    s.ease = clamp(s.ease + 0.05, 1.3, 3)

    if (s.stage < GRADUATED_STAGE) {
      s.stage += 1
      s.interval = LEARN_STEPS[Math.min(s.stage, LEARN_STEPS.length) - 1]
    } else {
      s.interval = Math.min(Math.round(Math.max(base, DAY) * s.ease), MAX_INTERVAL)
    }
  }

  s.due = now + s.interval
  return s
}

/** 排序权重：逾期越久、错得越多，越靠前（错误次数影响封顶，不会无限放大） */
export function priority(s: SrsState | undefined, now = Date.now()): number {
  if (!s) return 0
  const overdue = Math.max(0, now - s.due) / DAY
  return overdue + Math.min(s.mistakes ?? 0, MISTAKE_WEIGHT_CAP) * 1.5
}

export function isDue(s: SrsState | undefined, now = Date.now()): boolean {
  return !!s && s.due <= now
}

/** 给界面用的「下次复习」描述 */
export function describeInterval(ms: number): string {
  if (ms < 60 * MINUTE) return `${Math.max(1, Math.round(ms / MINUTE))} 分钟`
  if (ms < DAY) return `${Math.round(ms / (60 * MINUTE))} 小时`
  return `${Math.round(ms / DAY)} 天`
}
