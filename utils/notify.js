// 微信通知（PushPlus 推送加）
//
// 两类通知：
// 1. 管理员通知（用户下单 / 用户取消订单）：用 token 直接推给管理员微信。
// 2. 家人通知（管理员接单 / 做好了 / 取消订单）：带群组编码 topic，广播给群里所有家人。
//
// 使用前必做：
// 1. 微信扫码登录 https://www.pushplus.plus ，完成实名认证，复制 token 填到 PUSHPLUS_TOKEN。
// 2. 在 pushplus.plus → 个人中心 → 群组管理 新建一个群，让家人扫码加入，
//    复制群组编码填到 PUSHPLUS_TOPIC（留空则家人通知不会发送，不影响下单主流程）。
// 3. 小程序 request 合法域名需包含 https://www.pushplus.plus
//    （若后台显示「已托管给第三方」，需由第三方平台侧添加）。

// PushPlus token 与群组编码保存在本地私密配置中，避免提交到 GitHub。
let localConfig = {}
try {
  localConfig = require('./notify-config.local.js')
} catch (error) {
  localConfig = {}
}
const PUSHPLUS_TOKEN = localConfig.PUSHPLUS_TOKEN || ''
const PUSHPLUS_TOPIC = localConfig.PUSHPLUS_TOPIC || ''

const PUSHPLUS_URL = 'https://www.pushplus.plus/send'

function hasToken() {
  return typeof PUSHPLUS_TOKEN === 'string' && PUSHPLUS_TOKEN.trim().length > 0
}

function hasTopic() {
  return typeof PUSHPLUS_TOPIC === 'string' && PUSHPLUS_TOPIC.trim().length > 0
}

function callPushPlus(title, content, topic) {
  if (!hasToken()) return Promise.resolve({ skipped: true })
  return new Promise((resolve) => {
    const data = {
      token: PUSHPLUS_TOKEN.trim(),
      title: title || '麦家厨房通知',
      content: content || '',
      template: 'markdown',
    }
    // 带 topic 时 PushPlus 会广播给该群组所有成员；不带则只推给 token 所属的管理员。
    if (topic && String(topic).trim()) data.topic = String(topic).trim()
    wx.request({
      url: PUSHPLUS_URL,
      method: 'POST',
      header: { 'Content-Type': 'application/json' },
      data,
      timeout: 8000,
      success(res) {
        const ok = res && res.statusCode === 200 && res.data && res.data.code === 200
        resolve({ ok: !!ok, data: res && res.data })
      },
      fail() {
        resolve({ ok: false })
      },
    })
  })
}

// 订单公共信息：下单人、用餐时间、菜品、备注
function buildOrderLines(order) {
  const lines = []
  if (order.ownerName) lines.push('**下单人：** ' + order.ownerName)
  if (order.mealTime) lines.push('**用餐时间：** ' + order.mealTime)
  lines.push('')
  lines.push('**菜品：**')
  const items = order.items || []
  if (!items.length) lines.push('- （无菜品）')
  items.forEach((item) => {
    lines.push('- ' + (item.name || '未知菜品') + ' x' + (Number(item.qty) || 1))
  })
  if (order.note) {
    lines.push('')
    lines.push('**备注：** ' + order.note)
  }
  return lines
}

function buildOrderContent(order) {
  const lines = ['### 麦家厨房 · 新订单', '']
  lines.push.apply(lines, buildOrderLines(order))
  if (order.id) {
    lines.push('')
    lines.push('订单号 #' + order.id)
  }
  if (order.createdAt) lines.push('下单时间：' + order.createdAt)
  return lines.join('\n')
}

function buildCancelContent(order) {
  const lines = ['### 麦家厨房 · 订单已取消', '']
  lines.push('> 家人取消了订单，请留意别白做。', '')
  lines.push.apply(lines, buildOrderLines(order))
  if (order.id) {
    lines.push('')
    lines.push('订单号 #' + order.id)
  }
  if (order.cancelledAt) lines.push('取消时间：' + order.cancelledAt)
  return lines.join('\n')
}

function buildStatusContent(order, status) {
  const isDone = status === 'done'
  const isCancelled = status === 'cancelled'
  const title = isDone ? '做好了' : isCancelled ? '订单已取消' : '接单啦'
  const tip = isDone
    ? '> 餐已经做好啦，可以来吃了～'
    : isCancelled
      ? '> 这单厨房取消了，先不用等啦。'
      : '> 厨房已经接单，开始做了～'
  const lines = ['### 麦家厨房 · ' + title, '']
  lines.push(tip, '')
  lines.push.apply(lines, buildOrderLines(order))
  if (order.id) {
    lines.push('')
    lines.push('订单号 #' + order.id)
  }
  return lines.join('\n')
}

async function notifyAdmin(title, content) {
  try {
    return await callPushPlus(title, content)
  } catch (error) {
    // 推送失败绝不能影响下单 / 取消主流程
    return { ok: false }
  }
}

async function notifyNewOrder(order) {
  const safeOrder = order || {}
  const who = safeOrder.ownerName ? '（' + safeOrder.ownerName + '）' : ''
  return notifyAdmin('麦家厨房 · 新订单' + who, buildOrderContent(safeOrder))
}

async function notifyCancelOrder(order) {
  const safeOrder = order || {}
  const who = safeOrder.ownerName ? '（' + safeOrder.ownerName + '）' : ''
  return notifyAdmin('麦家厨房 · 订单已取消' + who, buildCancelContent(safeOrder))
}

// 管理员改状态（接单 / 做好了 / 取消订单）：广播给群组里的所有家人。没配群组编码时静默跳过。
async function notifyOrderStatus(order, status) {
  if (!hasTopic()) return Promise.resolve({ skipped: true })
  if (status !== 'cooking' && status !== 'done' && status !== 'cancelled') {
    return Promise.resolve({ skipped: true })
  }
  try {
    const safeOrder = order || {}
    const who = safeOrder.ownerName ? '（' + safeOrder.ownerName + '）' : ''
    const name =
      status === 'done' ? '做好了' : status === 'cancelled' ? '订单已取消' : '接单啦'
    return await callPushPlus(
      '麦家厨房 · ' + name + who,
      buildStatusContent(safeOrder, status),
      PUSHPLUS_TOPIC,
    )
  } catch (error) {
    return { ok: false }
  }
}

function sendTest() {
  if (!hasToken()) return Promise.resolve({ skipped: true })
  return callPushPlus(
    '麦家厨房 · 通知测试',
    '### 通知测试\n\n你在微信里看到这条消息，说明管理员微信通知已经配置成功。',
  )
}

module.exports = {
  hasToken,
  hasTopic,
  notifyNewOrder,
  notifyCancelOrder,
  notifyOrderStatus,
  sendTest,
}
