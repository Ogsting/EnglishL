// 验证动态队列：造 N 个到期 + M 个未到期，看队列里各是多少
import fs from 'node:fs'

const BASE = process.env.CDP || 'http://127.0.0.1:9222'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const words = JSON.parse(fs.readFileSync('src/data/words.json', 'utf8'))
const ids = words.slice(0, 80).map((w) => w.w.toLowerCase())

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

async function scenario(name, dueCount, aheadCount) {
  const now = Date.now()
  const srs = {}
  ids.slice(0, dueCount).forEach((w) => {
    srs[w] = {
      id: w,
      ease: 2.5,
      interval: 86400000,
      due: now - 3600000,
      mistakes: 0,
      seen: 2,
      last: now - 86400000
    }
  })
  ids.slice(dueCount, dueCount + aheadCount).forEach((w) => {
    srs[w] = {
      id: w,
      ease: 2.5,
      interval: 3 * 86400000,
      due: now + 3 * 86400000,
      mistakes: 0,
      seen: 2,
      last: now
    }
  })

  await evalJs(`(() => {
    const raw = localStorage.getItem('englishl:state:v2')
    const s = raw ? JSON.parse(raw) : {}
    s.srs = ${JSON.stringify(srs)}
    s.bookId = 'all'
    s.session = { home: null, own: null }
    s.newSeen = 0
    s.newSeenDate = ''
    localStorage.setItem('englishl:state:v2', JSON.stringify(s))
    return 'ok'
  })()`)
  await send('Page.reload')
  await sleep(2200)

  const queue = JSON.parse(
    await evalJs(`JSON.stringify(JSON.parse(localStorage.getItem('englishl:state:v2')).session.home.queue)`)
  )
  const dueIds = new Set(ids.slice(0, dueCount))
  const aheadIds = new Set(ids.slice(dueCount, dueCount + aheadCount))
  const c = { due: 0, ahead: 0, fresh: 0 }
  for (const q of queue) {
    if (dueIds.has(q)) c.due++
    else if (aheadIds.has(q)) c.ahead++
    else c.fresh++
  }
  console.log(`[${name}] due=${dueCount} ahead=${aheadCount}`)
  console.log(`   queue=${queue.length}: due ${c.due}, new ${c.fresh}, ahead ${c.ahead}`)
}

await scenario('few-due', 5, 50)
await scenario('many-due', 40, 15)
await scenario('huge-due', 70, 10)

ws.close()
