// 验证单词书：切换后词表变化、卡片重抽
const BASE = process.env.CDP || 'http://127.0.0.1:9222'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const list = await (await fetch(`${BASE}/json`)).json()
const page = list.find((t) => t.type === 'page')
const ws = new WebSocket(page.webSocketDebuggerUrl)
let id = 0
const waiters = new Map()
ws.addEventListener('message', (ev) => {
  const m = JSON.parse(ev.data)
  if (m.id && waiters.has(m.id)) {
    const { resolve, reject } = waiters.get(m.id)
    waiters.delete(m.id)
    m.error ? reject(new Error(JSON.stringify(m.error))) : resolve(m.result)
  }
})
await new Promise((r) => ws.addEventListener('open', r, { once: true }))
const send = (method, params = {}) => {
  const mid = ++id
  ws.send(JSON.stringify({ id: mid, method, params }))
  return new Promise((resolve, reject) => waiters.set(mid, { resolve, reject }))
}
const evalJs = async (expr) => {
  const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true })
  return r.result?.value
}

await send('Runtime.enable')
await sleep(1800)

const chip = () => evalJs(`document.querySelector('.book-chip')?.innerText.replace(/\\n/g,' ')`)
console.log('① 默认单词书:', await chip(), '| 卡片:', await evalJs(`document.querySelector('.face.front .word')?.textContent`))

await evalJs(`document.querySelector('.book-chip')?.click()`)
await sleep(500)
console.log('② 书单:', await evalJs(`[...document.querySelectorAll('.book-item')].map(e=>e.innerText.replace(/\\n/g,' ')).join(' | ')`))

// 选第二项（六级高频）
await evalJs(`document.querySelectorAll('.book-item')[1]?.click()`)
await sleep(900)
console.log('③ 切到六级高频:', await chip(), '| 新卡片:', await evalJs(`document.querySelector('.face.front .word')?.textContent`))
console.log('④ 会话队列:', await evalJs(`(() => { const s = JSON.parse(localStorage.getItem('englishl:state:v2')||'{}');
  return JSON.stringify({ book: s.bookId, len: s.session?.home?.queue?.length, first: s.session?.home?.queue?.[0] }); })()`))

ws.close()
