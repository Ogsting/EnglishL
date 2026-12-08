// 验证补考逻辑：答对不补考，答错补考一次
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
    s.srs = {}
    s.session = { home: null, own: null }
    s.bookId = 'all'
    localStorage.setItem('englishl:state:v2', JSON.stringify(s))
    return 'ok'
  })()`)
  await send('Page.reload')
  await sleep(2000)
}
const queue = async () =>
  JSON.parse(await evalJs(`JSON.stringify(JSON.parse(localStorage.getItem('englishl:state:v2')).session.home.queue)`))

async function drag(fromX, fromY, toX, toY, steps = 12) {
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: fromX, y: fromY, button: 'left', clickCount: 1 })
  for (let i = 1; i <= steps; i++) {
    await send('Input.dispatchMouseEvent', {
      type: 'mouseMoved',
      x: fromX + ((toX - fromX) * i) / steps,
      y: fromY + ((toY - fromY) * i) / steps,
      button: 'left',
      buttons: 1
    })
    await sleep(16)
  }
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: toX, y: toY, button: 'left', clickCount: 1 })
}
async function tap() {
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 260, y: 500, button: 'left', clickCount: 1 })
  await sleep(40)
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 260, y: 500, button: 'left', clickCount: 1 })
}

// ① 答对
await reset()
let q1 = await queue()
await drag(340, 500, 90, 520) // 左滑 = 认识
await sleep(500)
await tap()
await sleep(1200)
let q2 = await queue()
console.log(`[答对] 队列 ${q1.length} -> ${q2.length}，该词出现 ${q2.filter((x) => x === q1[0]).length} 次`)

// ② 答错
await reset()
let q3 = await queue()
await drag(90, 500, 340, 520) // 右滑 = 不认识
await sleep(500)
await tap()
await sleep(1200)
let q4 = await queue()
const idx = q4.indexOf(q3[0], 1)
console.log(`[答错] 队列 ${q3.length} -> ${q4.length}，该词出现 ${q4.filter((x) => x === q3[0]).length} 次，补考位置 ${idx}`)

ws.close()
