// 数据兼容性测试：用「老格式」state 灌进 localStorage，看新版本能不能正常加载
import fs from 'node:fs'

const BASE = process.env.CDP || 'http://127.0.0.1:9222'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const words = JSON.parse(fs.readFileSync('src/data/words.json', 'utf8'))
const pick = (w) => words.find((x) => x.w.toLowerCase() === w)

const list = await (await fetch(`${BASE}/json`)).json()
const page = list.find((t) => t.type === 'page')
const ws = new WebSocket(page.webSocketDebuggerUrl)
let id = 0
const waiters = new Map()
const logs = []
ws.addEventListener('message', (ev) => {
  const m = JSON.parse(ev.data)
  if (m.method === 'Runtime.exceptionThrown') {
    logs.push('EXC: ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text))
  }
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
    logs.push('ERR: ' + m.params.args.map((a) => a.value ?? a.description).join(' '))
  }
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

// ── 构造 3 个版本之前的老数据（没有 stage / session / bookId / speak / wordOverrides）
const now = Date.now()
const dk = (offsetDays) => {
  const d = new Date(now + offsetDays * 86400000)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
const old = {
  themeId: 'minecraft',
  srs: {
    abandon: { id: 'abandon', ease: 2.6, interval: 86400000, due: now - 3600000, mistakes: 1, seen: 4, last: now - 86400000 },
    ability: { id: 'ability', ease: 2.4, interval: 0, due: now - 7200000, mistakes: 0, seen: 1, last: now - 7200000 },
    absorb: { id: 'absorb', ease: 2.5, interval: 259200000, due: now + 86400000, mistakes: 0, seen: 6, last: now }
  },
  own: [{ id: 'own:hello', w: 'hello', cn: '你好', tag: 'own' }],
  wrong: { abandon: { count: 3, last: now - 3600000 } },
  rank: { coals: 13, days: { [dk(-1)]: { count: 50, settled: true } } },
  goal: 50,
  newPerDay: 12,
  lastOpen: dk(-1),
  newSeenDate: dk(-1),
  newSeen: 12
}

await evalJs(`localStorage.setItem('englishl:state:v2', ${JSON.stringify(JSON.stringify(old))})`)
await send('Page.reload')
await sleep(2500)

const errs = logs.filter((l) => l.startsWith('EXC') || l.startsWith('ERR'))
console.log('① 加载老数据后报错:', errs.length ? errs.join(' | ') : '无')

const migrated = JSON.parse(await evalJs(`localStorage.getItem('englishl:state:v2')`))
console.log('② 迁移结果:')
console.log('   bookId =', migrated.bookId, '(老数据应为 all)')
console.log('   abandon.stage =', migrated.srs.abandon.stage, '(interval=1d -> 应为 3)')
console.log('   ability.stage =', migrated.srs.ability.stage, '(interval=0 -> 应为 0)')
console.log('   absorb.stage  =', migrated.srs.absorb.stage, '(interval=3d -> 应为 3)')
console.log('   rank.coals =', migrated.rank.coals, '| wrong =', Object.keys(migrated.wrong).length, '| own =', migrated.own.length)

// ── UI 层校验
console.log('③ 界面:')
console.log('   段位徽章:', await evalJs(`document.querySelector('.badge')?.innerText.replace(/\\n/g,' ')`))
console.log('   队列长度:', await evalJs(`JSON.parse(localStorage.getItem('englishl:state:v2')).session?.home?.queue?.length`))
console.log('   首张卡片:', await evalJs(`document.querySelector('.face.front .word')?.textContent`))

// 切到错题本看旧数据是否还在
await evalJs(`document.querySelectorAll('.tabbar .tab')[2]?.click()`)
await sleep(600)
console.log('   错题本条数:', await evalJs(`document.querySelectorAll('.list .row').length`))
console.log('   错题本首条:', await evalJs(`document.querySelector('.list .row .en')?.textContent`))

// 切到单词本
await evalJs(`document.querySelectorAll('.tabbar .tab')[1]?.click()`)
await sleep(600)
console.log('   单词本条数:', await evalJs(`document.querySelectorAll('.list .row').length`))

console.log('④ 全程报错:', errs.length ? errs.join(' | ') : '无')
ws.close()
