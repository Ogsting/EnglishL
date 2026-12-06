import type { Word } from './types'

/**
 * 单词书：把 5805 个词按「考试范围 + 语料词频」切成不同的学习集合。
 *
 * 高频怎么来的：不采用网上来源不明的「高频 700 词」表，而是用词库里自带的
 * 语料词频排名（COCA 的 frq / BNC 的 bnc）排序后取前 N 个 —— 可复现、可调阈值、
 * 与词库同源（ECDICT, MIT）。
 */
export interface WordBook {
  id: string
  name: string
  desc: string
  /** 只取这个 tag 的词；不填表示全部 */
  tag?: 'cet4' | 'cet6'
  /** 按词频取前 N 个；不填表示全量 */
  limit?: number
}

export const BOOKS: WordBook[] = [
  {
    id: 'cet4-high',
    name: '四级高频',
    desc: '四级词里最常出现的前 500 个，按语料词频排序',
    tag: 'cet4',
    limit: 500
  },
  {
    id: 'cet6-high',
    name: '六级高频',
    desc: '六级词里最常出现的前 500 个，按语料词频排序',
    tag: 'cet6',
    limit: 500
  },
  {
    id: 'cet4-all',
    name: '四级全量',
    desc: '全部四级词，适合完整过一遍',
    tag: 'cet4'
  },
  {
    id: 'cet6-all',
    name: '六级全量',
    desc: '全部六级词',
    tag: 'cet6'
  },
  {
    id: 'all',
    name: '全部四六级',
    desc: '四级 + 六级，5805 个词'
  }
]

export const DEFAULT_BOOK = 'cet4-high'

export function getBook(id: string | undefined): WordBook {
  return BOOKS.find((b) => b.id === id) ?? BOOKS[0]
}

/** 把完整词表按单词书过滤；limit 时按词频升序取前 N（无词频的排最后） */
export function bookWords(book: WordBook, all: Word[]): Word[] {
  let list = book.tag ? all.filter((w) => w.tag === book.tag) : all.slice()
  if (book.limit && list.length > book.limit) {
    list = list
      .slice()
      .sort((a, b) => (a.f || Number.MAX_SAFE_INTEGER) - (b.f || Number.MAX_SAFE_INTEGER))
      .slice(0, book.limit)
  }
  return list
}
