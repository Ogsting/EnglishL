// 验证：已学/待复习按当前单词书统计
import fs from 'node:fs'

const BASE = process.env.CDP || 'http://127.0.0.1:9237'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const words = JSON.parse(fs.readFileSync('src/data/words.json', 'utf8'))
const cet4 = words.filter((w) => w.tag === 'cet4').slice(0, 800)
const cet6 = words.filter((w) => w.tag === 'cet6')

const list = await (await fetch(`${BASE}/json`)).json()
const page = list.find((t) => t.type === 'page')
const ws = new WebSocket(page.webSocketDebuggerUrl)
let id = 0
const waiters = new Map()
ws.addEventListener('message', (ev) => {
  const m = JSON.parse(ev.data)
  if (m.id && waiters.has(m.id)) {
    waiters.get(m.id)(m.result)
    waiters.delete(m.id)
  }
})
await new Promise((r) => ws.addEventListener('open', r, { once: true }))
const send = (method, params = {}) =>
  new Promise((resolve) => {
    const mid = ++id
    waiters.set(mid, resolve)
    ws.send(JSON.stringify({ id: mid, method, params }))
  })
const evalJs = async (expr) => (await send('Runtime.evaluate', { expression: expr, returnByValue: true })).result?.value

await send('Page.enable')

// 造 800 个「四级已学」的词
const srs = {}
const now = Date.now()
for (const w of cet4) {
  srs[w.w.toLowerCase()] = { id: w.w.toLowerCase(), ease: 2.5, interval: 86400000, due: now + 86400000, mistakes: 0, seen: 2, stage: 4 }
}
await evalJs(`(() => {
  const s = JSON.parse(localStorage.getItem('englishl:state:v2') || '{}')
  s.srs = ${JSON.stringify(srs)}
  s.bookId = 'all'
  s.session = { home: null, own: null }
  localStorage.setItem('englishl:state:v2', JSON.stringify(s)); return 'ok'
})()`)
await send('Page.reload')
await sleep(2200)

const header = () => evalJs(`document.querySelector('.view-title span')?.textContent.replace(/\\s+/g,' ')`)
console.log('① book=全部，已学 800 个四级词 ->', await header())

// 打开单词书面板，看每本书的进度
await evalJs(`document.querySelector('.book-chip')?.click()`)
await sleep(600)
console.log('② 面板进度:', await evalJs(`[...document.querySelectorAll('.book-item')].map(e=>e.innerText.replace(/\\n/g,' ')).join(' | ')`))

// 切到六级全量（第 4 项，索引 3）
await evalJs(`document.querySelectorAll('.book-item')[3]?.click()`)
await sleep(900)
console.log('③ 切到六级全量 ->', await header())

// 再切回全部
await evalJs(`document.querySelector('.book-chip')?.click()`)
await sleep(500)
await evalJs(`document.querySelectorAll('.book-item')[4]?.click()`)
await sleep(900)
console.log('④ 切回全部 ->', await header())

console.log('四级词数:', cet4.length, '| 六级词数:', cet6.length)
ws.close()
