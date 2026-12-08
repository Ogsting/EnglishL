// 验证：没有每日新词硬上限，用户加码就能继续学
import fs from 'node:fs'

const BASE = process.env.CDP || 'http://127.0.0.1:9222'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const words = JSON.parse(fs.readFileSync('src/data/words.json', 'utf8'))
const ids = words.slice(0, 60).map((w) => w.w.toLowerCase())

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

// 造一个「今天已经学了 50 个新词」的状态：旧实现会因为每日上限给 0 个
await evalJs(`(() => {
  const raw = localStorage.getItem('englishl:state:v2')
  const s = raw ? JSON.parse(raw) : {}
  s.srs = {}
  s.bookId = 'all'
  s.session = { home: null, own: null }
  const d = new Date()
  s.newSeenDate = d.getFullYear() + '-' + String(d.getMonth()+1).padStart(2,'0') + '-' + String(d.getDate()).padStart(2,'0')
  s.newSeen = 50
  localStorage.setItem('englishl:state:v2', JSON.stringify(s))
  return 'ok'
})()`)
await send('Page.reload')
await sleep(2200)

const q1 = JSON.parse(await evalJs(`JSON.stringify(JSON.parse(localStorage.getItem('englishl:state:v2')).session.home.queue)`))
console.log(`今天已经学过 50 个新词，重新打开后队列长度 = ${q1.length}`)

// 刷完这一组，点「继续学 10 个新词」
await evalJs(`(() => {
  const s = JSON.parse(localStorage.getItem('englishl:state:v2'))
  s.session.home.idx = s.session.home.queue.length
  localStorage.setItem('englishl:state:v2', JSON.stringify(s))
  return 'ok'
})()`)
await send('Page.reload')
await sleep(2200)

const btn = await evalJs(`!!document.querySelector('.empty .btn')`)
console.log('空状态出现"继续学"按钮:', btn)
await evalJs(`document.querySelector('.empty .btn')?.click()`)
await sleep(800)

const q2 = JSON.parse(await evalJs(`JSON.stringify(JSON.parse(localStorage.getItem('englishl:state:v2')).session.home.queue)`))
console.log(`点一次「继续学 10 个」后队列长度 = ${q2.length}（预期 = 24 + 10 = 34）`)

ws.close()
