import type { Grade, SrsState } from './types'

export const MINUTE = 60 * 1000
export const HOUR = 60 * MINUTE
export const DAY = 24 * HOUR

/** 每次答对，错误次数衰减多少 */
const MISTAKE_DECAY = 0.5
/** 错误次数对排序权重的影响上限 */
const MISTAKE_WEIGHT_CAP = 4
/** 阶段上限（STEPS 长度 - 1） */
const MAX_STAGE = 12

/**
 * 经典艾宾浩斯复习阶梯（由遗忘曲线推导的常见排期）：
 *
 *   stage 0 = 新词（未学）
 *   1 → 5 分钟
 *   2 → 30 分钟
 *   3 → 12 小时
 *   4 → 1 天      ← 到这里算「毕业」，进入正常复习
 *   5 → 2 天
 *   6 → 4 天
 *   7 → 7 天
 *   8 → 15 天
 *   9 → 30 天
 *  10 → 60 天
 *  11 → 120 天
 *  12 → 180 天（封顶）
 */
const STEPS = [
  0,
  5 * MINUTE,
  30 * MINUTE,
  12 * HOUR,
  DAY,
  2 * DAY,
  4 * DAY,
  7 * DAY,
  15 * DAY,
  30 * DAY,
  60 * DAY,
  120 * DAY,
  180 * DAY
]

/** 到这个 stage 算毕业（1 天） */
export const GRADUATED_STAGE = 4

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
const stepOf = (stage: number) => STEPS[Math.min(Math.max(stage, 0), MAX_STAGE)]

/**
 * 三档评分：
 *
 * - 认识：沿阶梯前进一级（5min → 30min → 12h → 1d → 2d → 4d → …）
 * - 模糊：学习阶段停在 30 分钟；已毕业则退回一级
 * - 不认识：学习阶段打回 5 分钟；已毕业退到 30 分钟（relearning）
 *
 * 答对时累计错误数衰减 0.5；ease 仅作记录与调参用，间隔由阶梯决定。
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

  const graduated = s.stage >= GRADUATED_STAGE

  if (result === 'unknown') {
    s.mistakes += 1
    s.ease = clamp(s.ease - 0.15, 1.3, 3)
    if (graduated) {
      // 熟词失手：退到 relearning 的 30 分钟，不从零开始
      s.stage = 2
    } else {
      s.stage = 0
    }
    s.interval = stepOf(s.stage === 2 ? 2 : 1)
  } else if (result === 'fuzzy') {
    s.ease = clamp(s.ease - 0.05, 1.3, 3)
    if (graduated) {
      s.stage = Math.max(GRADUATED_STAGE, s.stage - 1)
      s.interval = stepOf(s.stage)
    } else {
      s.interval = stepOf(2) // 30 分钟
    }
  } else {
    // know
    s.mistakes = Math.max(0, s.mistakes - MISTAKE_DECAY)
    s.ease = clamp(s.ease + 0.05, 1.3, 3)
    s.stage = Math.min(s.stage + 1, MAX_STAGE)
    s.interval = stepOf(s.stage)
  }

  s.due = now + s.interval
  return s
}

/** 排序权重：逾期越久、错得越多，越靠前（错误次数影响封顶） */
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
  if (ms < HOUR) return `${Math.max(1, Math.round(ms / MINUTE))} 分钟`
  if (ms < DAY) return `${Math.round(ms / HOUR)} 小时`
  return `${Math.round(ms / DAY)} 天`
}
