// 排查：加载老数据后 rank 为什么变成 0
const BASE = process.env.CDP || 'http://127.0.0.1:9236'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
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

console.log('今天:', await evalJs(`new Date().toString()`))
const raw = await evalJs(`localStorage.getItem('englishl:state:v2')`)
const s = JSON.parse(raw)
console.log('rank:', JSON.stringify(s.rank))
console.log('lastOpen:', s.lastOpen, '| days keys:', Object.keys(s.rank.days || {}))
ws.close()
