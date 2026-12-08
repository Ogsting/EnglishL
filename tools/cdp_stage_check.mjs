// 验证：学习阶段的词会在本轮内被重新插入队列
import fs from 'node:fs'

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
await send('Runtime.enable')

// 清空学习记录，保证是全新词
await evalJs(`(() => {
  const s = JSON.parse(localStorage.getItem('englishl:state:v2') || '{}')
  s.srs = {}
  s.session = { home: null, own: null }
  s.bookId = 'all'
  localStorage.setItem('englishl:state:v2', JSON.stringify(s))
  return 'ok'
})()`)
await send('Page.reload')
await sleep(2200)

const before = JSON.parse(await evalJs(`JSON.stringify(JSON.parse(localStorage.getItem('englishl:state:v2')).session.home.queue)`))
const word = await evalJs(`document.querySelector('.face.front .word')?.textContent`)
console.log('队列长度', before.length, '| 第一张:', word)

// 左滑 = 认识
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
await drag(340, 500, 90, 520)
await sleep(500)
// 点一下结算
await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 260, y: 500, button: 'left', clickCount: 1 })
await sleep(40)
await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 260, y: 500, button: 'left', clickCount: 1 })
await sleep(1200)

const after = JSON.parse(await evalJs(`JSON.stringify(JSON.parse(localStorage.getItem('englishl:state:v2')).session.home.queue)`))
const srs = JSON.parse(await evalJs(`JSON.stringify(JSON.parse(localStorage.getItem('englishl:state:v2')).srs)`))
const first = before[0]
const occurrences = after.filter((x) => x === first).length
console.log('评分后队列长度', after.length, '| 该词在队列中出现次数', occurrences)
console.log('该词的 srs:', JSON.stringify(srs[first]))
ws.close()
