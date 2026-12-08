// 验证：答题不再插牌 + 空状态显示到期数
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

const reset = async () => {
  await evalJs(`(() => {
    const s = JSON.parse(localStorage.getItem('englishl:state:v2') || '{}')
    s.srs = {}; s.session = { home: null, own: null }; s.bookId = 'all'
    localStorage.setItem('englishl:state:v2', JSON.stringify(s)); return 'ok'
  })()`)
  await send('Page.reload')
  await sleep(2000)
}
const q = async () => JSON.parse(await evalJs(`JSON.stringify(JSON.parse(localStorage.getItem('englishl:state:v2')).session.home.queue)`))

async function drag(fromX, toX) {
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: fromX, y: 500, button: 'left', clickCount: 1 })
  for (let i = 1; i <= 12; i++) {
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: fromX + ((toX - fromX) * i) / 12, y: 500, button: 'left', buttons: 1 })
    await sleep(16)
  }
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: toX, y: 500, button: 'left', clickCount: 1 })
}
const tap = async () => {
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 260, y: 500, button: 'left', clickCount: 1 })
  await sleep(40)
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 260, y: 500, button: 'left', clickCount: 1 })
}

await reset()
let a = await q()
await drag(340, 90) // 左滑 认识
await sleep(500)
await tap()
await sleep(1100)
let b = await q()
console.log(`[答对] 队列 ${a.length} -> ${b.length}（应不变）`)

await reset()
a = await q()
await drag(90, 340) // 右滑 不认识
await sleep(500)
await tap()
await sleep(1100)
b = await q()
console.log(`[答错] 队列 ${a.length} -> ${b.length}（应不变）`)
const srs = JSON.parse(await evalJs(`JSON.stringify(JSON.parse(localStorage.getItem('englishl:state:v2')).srs)`))
const w0 = a[0]
console.log(`      该词 interval=${(srs[w0].interval / 60000).toFixed(0)} min, stage=${srs[w0].stage}`)

// 把该词改成已到期，然后跳到空状态看提示
await evalJs(`(() => {
  const s = JSON.parse(localStorage.getItem('englishl:state:v2'))
  const w = ${JSON.stringify(w0)}
  s.srs[w].due = Date.now() - 1000
  s.session.home.idx = s.session.home.queue.length
  localStorage.setItem('englishl:state:v2', JSON.stringify(s)); return 'ok'
})()`)
await send('Page.reload')
await sleep(2200)
console.log('[空状态]', (await evalJs(`document.querySelector('.empty')?.innerText.replace(/\\n/g,' / ')`)))
ws.close()
