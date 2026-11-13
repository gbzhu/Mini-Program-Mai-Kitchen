// 数据访问层：所有云数据库 / 存储 / 登录调用都收在这里，页面只跟它打交道。
const { cloud, publicConfig } = require('./cloud')

const DISH_COLUMNS =
  'id, owner_id, name, category, cover_path, cover_url, summary, difficulty, minutes, ingredients, steps, video_path, video_url, video_cover_path, source_title, source_url, tutorial_images, show_video_tutorial, show_image_tutorial, available, sort, created_at, updated_at'

const ORDER_COLUMNS = 'id, owner_id, owner_name, items, note, meal_time, status, created_at, updated_at'

const STATUS_TEXT = {
  pending: '待接单',
  cooking: '做菜中',
  done: '已完成',
  cancelled: '已取消',
}

function friendlyError(error, fallback) {
  const message = (error && error.message) || fallback || '请求失败'
  if (error && error.code === '42501') return '没有权限做这件事（只有管理员可以修改）'
  if (error && error.code === '42P01') return '数据表还没建好，请联系管理员'
  return message
}

function unwrap(result, fallback) {
  if (!result) throw new Error(fallback || '请求失败')
  if (result.error) {
    const error = new Error(friendlyError(result.error, fallback))
    error.code = result.error.code
    throw error
  }
  return result.data
}

/* ------------------------------ 登录 ------------------------------ */

async function getSession() {
  const { data, error } = await cloud.auth.getSession()
  if (error || !data) return null
  return data
}

async function requireSession() {
  const session = await getSession()
  if (!session) throw new Error('请先登录')
  return session
}

async function signInWithWechat() {
  const code = await new Promise((resolve, reject) => {
    wx.login({
      success(res) {
        if (res.code) resolve(res.code)
        else reject(new Error('微信登录没有返回 code'))
      },
      fail(err) {
        reject(new Error((err && err.errMsg) || 'wx.login 失败'))
      },
    })
  })

  let appid = ''
  try {
    appid = wx.getAccountInfoSync().miniProgram.appId
  } catch (err) {
    appid = ''
  }
  if (!appid) throw new Error('取不到小程序 appid，请在微信里打开')

  const { data, error } = await cloud.auth.signInWithWechat(code, appid)
  if (error) throw new Error(friendlyError(error, '微信登录失败'))
  return data
}

async function signOut() {
  await cloud.auth.signOut()
}

/* ------------------------------ 菜品 ------------------------------ */

async function listDishes() {
  const rows = unwrap(
    await cloud.database
      .from('dishes')
      .select(DISH_COLUMNS)
      .order('sort', { ascending: true })
      .order('id', { ascending: true })
      .limit(200),
    '加载菜品失败',
  )
  return rows || []
}

async function getDish(id) {
  const row = unwrap(
    await cloud.database.from('dishes').select(DISH_COLUMNS).eq('id', id).maybeSingle(),
    '加载菜品失败',
  )
  return row
}

async function getDishesByIds(ids) {
  const list = (ids || []).filter((id) => typeof id === 'number')
  if (!list.length) return []
  const rows = unwrap(
    await cloud.database.from('dishes').select(DISH_COLUMNS).in('id', list),
    '加载菜品失败',
  )
  return rows || []
}

function dishPayload(input) {
  return {
    name: input.name,
    category: input.category || '家常菜',
    cover_path: input.cover_path || null,
    cover_url: input.cover_url || null,
    summary: input.summary || '',
    difficulty: input.difficulty || '简单',
    minutes: Number(input.minutes) || 20,
    ingredients: input.ingredients || [],
    steps: input.steps || [],
    video_path: input.video_path || null,
    video_url: input.video_url || null,
    video_cover_path: input.video_cover_path || null,
    source_title: input.source_title || '',
    source_url: input.source_url || '',
    tutorial_images: Array.isArray(input.tutorial_images) ? input.tutorial_images : [],
    show_video_tutorial: input.show_video_tutorial === false ? false : true,
    show_image_tutorial: input.show_image_tutorial === false ? false : true,
    available: input.available === false ? false : true,
    sort: Number(input.sort) || 0,
    updated_at: new Date().toISOString(),
  }
}

async function saveDish(input) {
  const payload = dishPayload(input)
  if (input.id) {
    const rows = unwrap(
      await cloud.database.from('dishes').update(payload).eq('id', input.id).select(DISH_COLUMNS),
      '保存失败',
    )
    if (!rows || !rows.length) throw new Error('这道菜没有改动：可能不存在，或你不是管理员')
    return rows[0]
  }
  const rows = unwrap(
    await cloud.database.from('dishes').insert(payload).select(DISH_COLUMNS),
    '新增失败',
  )
  if (!rows || !rows.length) throw new Error('新增失败：只有管理员可以添加菜品')
  return rows[0]
}

async function updateDishSort(id, sort) {
  const rows = unwrap(
    await cloud.database
      .from('dishes')
      .update({ sort: Number(sort) || 0, updated_at: new Date().toISOString() })
      .eq('id', id)
      .select('id, sort'),
    '保存排序失败',
  )
  if (!rows || !rows.length) throw new Error('排序未保存：菜品不存在，或你不是管理员')
  return rows[0]
}

async function deleteDish(id) {
  const rows = unwrap(
    await cloud.database.from('dishes').delete().eq('id', id).select('id'),
    '删除失败',
  )
  if (!rows || !rows.length) throw new Error('删除失败：菜品不存在，或你不是管理员')
  return true
}

/* ------------------------------ 订单 ------------------------------ */

async function createOrder(options) {
  await requireSession()
  const rows = unwrap(
    await cloud.database
      .from('orders')
      .insert({
        items: options.items || [],
        note: options.note || '',
        meal_time: options.mealTime || '',
        status: 'pending',
        owner_name: options.ownerName || '',
      })
      .select(ORDER_COLUMNS),
    '下单失败',
  )
  if (!rows || !rows.length) throw new Error('下单失败，请确认已经登录')
  return rows[0]
}

async function listOrders(status) {
  await requireSession()
  let query = cloud.database
    .from('orders')
    .select(ORDER_COLUMNS)
    .order('id', { ascending: false })
    .limit(100)
  if (status && status !== 'all') query = query.eq('status', status)
  const rows = unwrap(await query, '加载订单失败')
  return rows || []
}

async function getOrder(id) {
  await requireSession()
  const row = unwrap(
    await cloud.database.from('orders').select(ORDER_COLUMNS).eq('id', id).maybeSingle(),
    '加载订单失败',
  )
  return row
}

async function updateOrderStatus(id, status) {
  const rows = unwrap(
    await cloud.database
      .from('orders')
      .update({ status, updated_at: new Date().toISOString() })
      .eq('id', id)
      .select(ORDER_COLUMNS),
    '更新状态失败',
  )
  if (!rows || !rows.length) throw new Error('更新失败：订单不存在或没有权限')
  return rows[0]
}

async function deleteOrder(id) {
  await requireSession()
  const rows = unwrap(
    await cloud.database.from('orders').delete().eq('id', id).select('id'),
    '删除失败',
  )
  if (!rows || !rows.length) throw new Error('删除失败：订单不存在或没有权限')
  return true
}

/* ------------------------------ 管理员 ------------------------------ */

async function isAdmin() {
  try {
    const value = unwrap(await cloud.database.rpc('is_admin'), '读取管理员状态失败')
    return !!value
  } catch (error) {
    return false
  }
}

async function claimAdmin(passphrase) {
  const session = await requireSession()
  const ok = unwrap(
    await cloud.database.rpc('claim_admin', {
      p_passphrase: String(passphrase || ''),
      p_uid: session.user.id,
    }),
    '口令校验失败',
  )
  return !!ok
}

async function setAdminPassphrase(oldPass, newPass) {
  const ok = unwrap(
    await cloud.database.rpc('set_admin_passphrase', {
      p_old: String(oldPass || ''),
      p_new: String(newPass || ''),
    }),
    '修改口令失败',
  )
  return !!ok
}

/* ------------------------------ 菜品图片 ------------------------------ */

// 图片直接以 base64 存进菜品表。原因：云存储的 shared/ 目录「只有已登录用户可读」，
// 未登录的家人打开点餐页会看不到图；而 dishes 表的 SELECT 策略是对所有人开放的，
// 把图放进表里才能保证「谁来看、登没登录，图都在」。
const COVER_MAX_WIDTH = 480 // 菜品图不用太大，压缩后一般 20~50KB
const COVER_MAX_CHARS = 120000 // base64 字符串上限（约 88KB 二进制）
const COVER_QUALITIES = [0.75, 0.6, 0.45]

function toDataUrl(base64, type) {
  return `data:${type || 'image/jpeg'};base64,${base64}`
}

// 用画布把大图缩到 480px 宽再转 JPEG（优先），不支持画布时退回微信自带的压缩接口。
async function imageToDataUrl(tempFilePath) {
  if (typeof wx.createOffscreenCanvas === 'function') {
    try {
      const info = await new Promise((resolve, reject) => {
        wx.getImageInfo({ src: tempFilePath, success: resolve, fail: reject })
      })
      const rawWidth = Number(info.width) || COVER_MAX_WIDTH
      const rawHeight = Number(info.height) || COVER_MAX_WIDTH
      const scale = Math.min(1, COVER_MAX_WIDTH / rawWidth)
      const width = Math.max(1, Math.round(rawWidth * scale))
      const height = Math.max(1, Math.round(rawHeight * scale))

      const canvas = wx.createOffscreenCanvas({ type: '2d', width, height })
      const image = canvas.createImage()
      await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('图片读取超时')), 10000)
        image.onload = () => {
          clearTimeout(timer)
          resolve()
        }
        image.onerror = () => {
          clearTimeout(timer)
          reject(new Error('图片读取失败'))
        }
        image.src = tempFilePath
      })
      canvas.getContext('2d').drawImage(image, 0, 0, width, height)

      let result = ''
      for (let i = 0; i < COVER_QUALITIES.length; i += 1) {
        result = canvas.toDataURL('image/jpeg', COVER_QUALITIES[i])
        if (result.length <= COVER_MAX_CHARS) return result
      }
      if (result) return result
    } catch (error) {
      // 画布这条路走不通时用下面的兜底
    }
  }

  const compressed = await new Promise((resolve, reject) => {
    wx.compressImage({
      src: tempFilePath,
      quality: 60,
      success: resolve,
      fail: (err) => reject(new Error((err && err.errMsg) || '图片压缩失败')),
    })
  })
  return toDataUrl(wx.getFileSystemManager().readFileSync(compressed.tempFilePath, 'base64'))
}

/* ------------------------------ 图片读取 ------------------------------ */

async function signedUrl(path, ttl) {
  if (!path) return ''
  const { data, error } = await cloud.storage.createSignedUrl(path, ttl || 3600)
  if (error || !data) return ''
  return data.signedUrl
}

async function signedUrlMap(paths, ttl) {
  const list = (paths || []).filter((item) => !!item)
  if (!list.length) return {}
  const { data, error } = await cloud.storage.createSignedUrls(list, ttl || 3600)
  if (error || !data) return {}
  const map = {}
  data.forEach((item) => {
    const url = item.signedUrl || item.signedURL
    if (item.path && url) map[item.path] = url
  })
  return map
}

// 菜品封面优先级：存在菜品表里的图（人人可见、永久）> 云存储里的旧图（仅登录可见）。
function coverOf(dish, urlMap) {
  if (!dish) return ''
  if (dish.cover_url) return dish.cover_url
  if (dish.cover_path && urlMap && urlMap[dish.cover_path]) return urlMap[dish.cover_path]
  return ''
}

async function signedUrl(path, ttl) {
  if (!path) return ''
  const { data, error } = await cloud.storage.createSignedUrl(path, ttl || 3600)
  if (error || !data) return ''
  return data.signedUrl
}

async function signedUrlMap(paths, ttl) {
  const list = (paths || []).filter((item) => !!item)
  if (!list.length) return {}
  const { data, error } = await cloud.storage.createSignedUrls(list, ttl || 3600)
  if (error || !data) return {}
  const map = {}
  data.forEach((item) => {
    const url = item.signedUrl || item.signedURL
    if (item.path && url) map[item.path] = url
  })
  return map
}

/* ------------------------------ 展示辅助 ------------------------------ */

function statusText(status) {
  return STATUS_TEXT[status] || status
}

function formatTime(iso) {
  if (!iso) return ''
  const date = new Date(iso)
  if (isNaN(date.getTime())) return String(iso)
  const pad = (n) => (n < 10 ? `0${n}` : String(n))
  return `${date.getMonth() + 1}月${date.getDate()}日 ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

// 把订单里所有菜的原材料汇总成一张采购清单（同名合并用量）。
function mergeIngredients(dishes, items) {
  const counts = {}
  const dishMap = {}
  ;(dishes || []).forEach((dish) => {
    dishMap[dish.id] = dish
  })
  ;(items || []).forEach((item) => {
    const dish = dishMap[item.dish_id]
    if (!dish) return
    const qty = Number(item.qty) || 1
    ;(dish.ingredients || []).forEach((raw) => {
      const name = raw && raw.name ? String(raw.name).trim() : ''
      if (!name) return
      const amount = raw && raw.amount ? String(raw.amount).trim() : '适量'
      if (!counts[name]) counts[name] = { name, amounts: [] }
      for (let i = 0; i < qty; i += 1) counts[name].amounts.push(amount)
    })
  })
  return Object.keys(counts).map((name) => ({
    name,
    amount: counts[name].amounts.join(' + '),
  }))
}

module.exports = {
  cloud,
  STATUS_TEXT,
  statusText,
  formatTime,
  mergeIngredients,
  getSession,
  requireSession,
  signInWithWechat,
  signOut,
  listDishes,
  getDish,
  getDishesByIds,
  saveDish,
  updateDishSort,
  deleteDish,
  createOrder,
  listOrders,
  getOrder,
  updateOrderStatus,
  deleteOrder,
  isAdmin,
  claimAdmin,
  setAdminPassphrase,
  imageToDataUrl,
  signedUrl,
  signedUrlMap,
  coverOf,
}
