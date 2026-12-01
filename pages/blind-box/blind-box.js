const api = require('../../utils/api')

const STORAGE_KEY = 'blindBoxDishes'
const DEFAULT_DISHES = [
  { key: 'custom-1', name: '三林肉夹馍', source: 'custom' },
  { key: 'custom-2', name: '老碗会疙瘩汤', source: 'custom' },
  {
    key: 'menu-97',
    id: '97',
    name: '顾二叔手作酸奶',
    source: 'menu',
    cover: '/assets/drinks/顾二叔手作酸奶.png',
  },
]

const FIREWORK_COLORS = ['#F8D75D', '#FF7A45', '#69CBD4', '#A889F0', '#EF5B93', '#54C47B', '#FF8FA3', '#FFFFFF']
const FIREWORK_ORIGINS = [
  [16, 28], [50, 20], [84, 30], [24, 54], [76, 56], [50, 42],
]
const FIREWORK_SPARKS = Array.from({ length: 96 }).map((_, index) => {
  const sparksPerBurst = 16
  const burst = Math.floor(index / sparksPerBurst)
  const angle = (index % sparksPerBurst) * (360 / sparksPerBurst)
  const origin = FIREWORK_ORIGINS[burst % FIREWORK_ORIGINS.length]
  const wave = Math.floor(burst / 2)
  return {
    id: index,
    style: `--angle:${angle}deg;--delay:${wave * 1.45 + (burst % 2) * 0.5 + (index % 4) * 0.035}s;--color:${FIREWORK_COLORS[index % FIREWORK_COLORS.length]};--origin-x:${origin[0]}%;--origin-y:${origin[1]}%;--distance:${105 + (index % 5) * 18}rpx;--spark-size:${9 + (index % 4) * 3}rpx;`,
  }
})

Page({
  data: {
    boxDishes: [],
    ballDishes: [],
    menuDishes: [],
    filteredMenuDishes: [],
    menuCategories: ['全部'],
    activeMenuCategory: '全部',
    menuKeyword: '',
    menuLoading: false,
    menuError: '',
    customName: '',
    showPicker: false,
    isPanelExpanded: false,
    drawOptions: ['1', '2', '3', '4', '5'],
    drawCount: 1,
    drawCountIndex: 0,
    isDrawing: false,
    showResult: false,
    resultName: '',
    resultCount: 1,
    resultRows: [],
    fireworkSparks: FIREWORK_SPARKS,
    statusText: '转动把手，让盲盒替你决定',
  },

  onLoad() {
    let saved = []
    let hasSavedSelection = false
    try {
      const storageInfo = wx.getStorageInfoSync()
      hasSavedSelection = Array.isArray(storageInfo.keys) && storageInfo.keys.indexOf(STORAGE_KEY) >= 0
      saved = wx.getStorageSync(STORAGE_KEY)
    } catch (error) {
      saved = []
      hasSavedSelection = false
    }
    const initial = hasSavedSelection && Array.isArray(saved) ? saved : DEFAULT_DISHES
    this.updateBox(initial, false)
    if (!hasSavedSelection) {
      try {
        wx.setStorageSync(STORAGE_KEY, initial)
      } catch (error) {
        // 首次默认值保存失败不影响当前使用
      }
    }
    this.loadMenu()
  },

  onHide() {
    this.setData({ isPanelExpanded: false, showPicker: false })
  },

  onUnload() {
    this.stopFireworks()
    if (this.drawTimer) clearTimeout(this.drawTimer)
  },

  toggleDishPanel() {
    this.setData({ isPanelExpanded: !this.data.isPanelExpanded })
  },

  onDrawCountChange(event) {
    const index = Number(event.detail.value) || 0
    this.setData({ drawCountIndex: index, drawCount: index + 1 })
  },

  async loadMenu() {
    this.setData({ menuLoading: true, menuError: '' })
    try {
      const dishes = await api.listDishes()
      const available = dishes.filter((dish) => dish.available !== false)
      const paths = available.filter((dish) => !dish.cover_url && dish.cover_path).map((dish) => dish.cover_path)
      const urlMap = await api.signedUrlMap(paths, 3600)
      this.rawMenuDishes = available.map((dish) => ({
        id: String(dish.id),
        name: dish.name,
        category: dish.category || '其他',
        cover: api.coverOf(dish, urlMap),
      }))
      const categoryMap = {}
      this.rawMenuDishes.forEach((dish) => { categoryMap[dish.category] = true })
      const priorityCategories = ['快手菜', '出去吃']
      const menuCategories = priorityCategories
        .filter((category) => categoryMap[category])
        .concat(Object.keys(categoryMap).filter((category) => priorityCategories.indexOf(category) < 0))
      this.setData({ menuCategories: ['全部'].concat(menuCategories), menuLoading: false })
      this.refreshMenuState()
    } catch (error) {
      this.rawMenuDishes = []
      this.setData({ menuLoading: false, menuError: error.message || '菜单读取失败，请稍后再试' })
    }
  },

  updateBox(dishes, save) {
    const normalized = (dishes || []).slice(0, 20).map((item, index) => ({
      key: String(item.key || `${item.source || 'custom'}-${item.id || index}-${item.name}`),
      id: item.id ? String(item.id) : '',
      name: String(item.name || '').trim(),
      source: item.source || 'custom',
      cover: item.cover || '',
      shortName: String(item.name || '').trim().slice(0, 4),
    })).filter((item) => item.name)
    this.setData({ boxDishes: normalized, ballDishes: normalized.slice(0, 10) })
    if (save !== false) {
      try {
        wx.setStorageSync(STORAGE_KEY, normalized)
      } catch (error) {
        // 本地存储失败不影响本次使用
      }
    }
    this.refreshMenuState(normalized)
  },

  refreshMenuState(boxOverride) {
    const boxDishes = boxOverride || this.data.boxDishes || []
    const selectedIds = {}
    boxDishes.forEach((item) => {
      if (item.source === 'menu' && item.id) selectedIds[item.id] = true
    })
    const menuDishes = (this.rawMenuDishes || []).map((dish) => Object.assign({}, dish, {
      inBox: !!selectedIds[dish.id],
    }))
    this.setData({ menuDishes }, () => this.applyMenuFilters())
  },

  applyMenuFilters() {
    const category = this.data.activeMenuCategory
    const keyword = String(this.data.menuKeyword || '').trim().toLowerCase()
    const filteredMenuDishes = (this.data.menuDishes || []).filter((dish) => {
      const categoryMatched = category === '全部' || dish.category === category
      const keywordMatched = !keyword || String(dish.name || '').toLowerCase().indexOf(keyword) >= 0
      return categoryMatched && keywordMatched
    })
    this.setData({ filteredMenuDishes })
  },

  selectMenuCategory(event) {
    this.setData({ activeMenuCategory: event.currentTarget.dataset.category }, () => this.applyMenuFilters())
  },

  onMenuSearch(event) {
    this.setData({ menuKeyword: event.detail.value }, () => this.applyMenuFilters())
  },

  clearMenuSearch() {
    this.setData({ menuKeyword: '' }, () => this.applyMenuFilters())
  },

  openPicker() {
    this.setData({ showPicker: true })
    if (!this.rawMenuDishes && !this.data.menuLoading) this.loadMenu()
  },

  closePicker() {
    this.setData({ showPicker: false })
  },

  stopTap() {},

  toggleMenuDish(event) {
    const id = String(event.currentTarget.dataset.id)
    const dish = (this.rawMenuDishes || []).find((item) => item.id === id)
    if (!dish) return
    const current = this.data.boxDishes.slice()
    const index = current.findIndex((item) => item.source === 'menu' && item.id === id)
    if (index >= 0) {
      current.splice(index, 1)
    } else {
      if (current.length >= 20) {
        wx.showToast({ title: '盲盒最多放 20 道菜', icon: 'none' })
        return
      }
      current.push({ key: `menu-${id}`, id, name: dish.name, source: 'menu', cover: dish.cover || '' })
    }
    this.updateBox(current)
  },

  onCustomInput(event) {
    this.setData({ customName: event.detail.value })
  },

  addCustomDish() {
    const name = String(this.data.customName || '').trim()
    if (!name) {
      wx.showToast({ title: '先输入一道菜名', icon: 'none' })
      return
    }
    if (this.data.boxDishes.some((item) => item.name === name)) {
      wx.showToast({ title: '这道菜已经在盲盒里了', icon: 'none' })
      return
    }
    if (this.data.boxDishes.length >= 20) {
      wx.showToast({ title: '盲盒最多放 20 道菜', icon: 'none' })
      return
    }
    const current = this.data.boxDishes.concat({
      key: `custom-${Date.now()}`,
      name,
      source: 'custom',
    })
    this.setData({ customName: '' })
    this.updateBox(current)
    wx.showToast({ title: `已加入 ${name}`, icon: 'none' })
  },

  removeDish(event) {
    const key = String(event.currentTarget.dataset.key)
    this.updateBox(this.data.boxDishes.filter((item) => item.key !== key))
  },

  pickRandomIndex(total, callback) {
    if (total <= 1) {
      callback(0)
      return
    }
    const fallback = () => callback(Math.floor(Math.random() * total))
    if (typeof wx.getRandomValues !== 'function') {
      fallback()
      return
    }
    const drawSecureIndex = () => {
      wx.getRandomValues({
        length: 4,
        success: (res) => {
          try {
            const value = new DataView(res.randomValues).getUint32(0, true)
            const unbiasedLimit = Math.floor(4294967296 / total) * total
            if (value >= unbiasedLimit) {
              drawSecureIndex()
              return
            }
            callback(value % total)
          } catch (error) {
            fallback()
          }
        },
        fail: fallback,
      })
    }
    drawSecureIndex()
  },

  pickRandomDishes(dishes, count, callback) {
    const pool = dishes.slice()
    const results = []
    const drawNext = () => {
      if (results.length >= count || pool.length === 0) {
        callback(results)
        return
      }
      this.pickRandomIndex(pool.length, (index) => {
        results.push(pool.splice(index, 1)[0])
        drawNext()
      })
    }
    drawNext()
  },

  buildResultRows(results) {
    const prepared = results.map((result) => {
      const menuDish = result.source === 'menu' && result.id
        ? (this.rawMenuDishes || []).find((item) => item.id === result.id)
        : null
      return {
        key: result.key,
        name: result.name,
        cover: (menuDish && menuDish.cover) || result.cover || '',
      }
    })
    let rows = []
    if (prepared.length <= 2) rows = [prepared]
    else if (prepared.length === 3) rows = [[prepared[0]], prepared.slice(1)]
    else if (prepared.length === 4) rows = [prepared.slice(0, 2), prepared.slice(2)]
    else rows = [prepared.slice(0, 2), prepared.slice(2, 5)]
    return rows.map((items, index) => ({ key: `row-${index}`, items }))
  },

  startDraw() {
    if (this.data.isDrawing) return
    if (this.data.boxDishes.length === 0) {
      wx.showToast({ title: '先放 1 道菜进盲盒', icon: 'none' })
      return
    }
    this.stopFireworks()
    this.setData({
      isDrawing: true,
      showResult: false,
      statusText: 'SHAKE · SHAKE · SHAKE',
    })
    if (typeof wx.vibrateShort === 'function') wx.vibrateShort({ type: 'light' })
    this.drawTimer = setTimeout(() => {
      const dishes = this.data.boxDishes
      const actualDrawCount = Math.min(this.data.drawCount, dishes.length)
      this.pickRandomDishes(dishes, actualDrawCount, (results) => {
        const names = results.map((item) => item.name)
        this.setData({
          isDrawing: false,
          showResult: true,
          resultName: names.join('、'),
          resultCount: results.length,
          resultRows: this.buildResultRows(results),
          statusText: `抽中了：${names.join('、')}`,
        }, () => this.launchFireworks())
        if (typeof wx.vibrateShort === 'function') wx.vibrateShort({ type: 'medium' })
      })
    }, 1600)
  },

  drawAgain() {
    this.stopFireworks()
    this.setData({ showResult: false }, () => this.startDraw())
  },

  acceptResult() {
    this.stopFireworks()
    this.setData({ showResult: false, statusText: `今天就吃：${this.data.resultName}` })
  },

  launchFireworks() {
    const query = wx.createSelectorQuery().in(this)
    query.select('#fireworks').fields({ node: true, size: true }).exec((res) => {
      if (!res || !res[0] || !res[0].node) return
      const canvas = res[0].node
      const ctx = canvas.getContext('2d')
      const dpr = (typeof wx.getWindowInfo === 'function' && wx.getWindowInfo().pixelRatio) || 2
      canvas.width = res[0].width * dpr
      canvas.height = res[0].height * dpr
      ctx.scale(dpr, dpr)
      const width = res[0].width
      const height = res[0].height
      const colors = ['#F8D75D', '#ED6B31', '#69CBD4', '#9C78E6', '#EF5B93', '#54C47B']
      const particles = []
      const burst = (x, y) => {
        for (let i = 0; i < 36; i += 1) {
          const angle = Math.PI * 2 * i / 36
          const speed = 2.4 + Math.random() * 3.8
          particles.push({ x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, alpha: 1, color: colors[i % colors.length], size: 2 + Math.random() * 3 })
        }
      }
      burst(width * .24, height * .28)
      burst(width * .76, height * .24)
      burst(width * .5, height * .42)
      let frame = 0
      const animate = () => {
        ctx.clearRect(0, 0, width, height)
        particles.forEach((particle) => {
          particle.x += particle.vx
          particle.y += particle.vy
          particle.vy += .035
          particle.vx *= .985
          particle.alpha -= .01
          if (particle.alpha <= 0) return
          ctx.globalAlpha = particle.alpha
          ctx.fillStyle = particle.color
          ctx.beginPath()
          ctx.arc(particle.x, particle.y, particle.size, 0, Math.PI * 2)
          ctx.fill()
        })
        ctx.globalAlpha = 1
        frame += 1
        if (frame === 36) {
          burst(width * .18, height * .52)
          burst(width * .82, height * .48)
        }
        if (frame === 100) {
          burst(width * .3, height * .2)
          burst(width * .7, height * .36)
        }
        if (frame === 170) {
          burst(width * .16, height * .34)
          burst(width * .5, height * .2)
          burst(width * .84, height * .3)
        }
        if (frame === 240) {
          burst(width * .28, height * .5)
          burst(width * .72, height * .52)
        }
        if (frame === 320) {
          burst(width * .15, height * .26)
          burst(width * .5, height * .38)
          burst(width * .85, height * .24)
        }
        if (frame === 410) {
          burst(width * .32, height * .18)
          burst(width * .68, height * .2)
        }
        if (frame < 520) this.fireworkFrame = canvas.requestAnimationFrame(animate)
      }
      this.fireworkCanvas = canvas
      animate()
    })
  },

  stopFireworks() {
    if (this.fireworkCanvas && this.fireworkFrame) {
      this.fireworkCanvas.cancelAnimationFrame(this.fireworkFrame)
    }
    this.fireworkCanvas = null
    this.fireworkFrame = null
  },
})
