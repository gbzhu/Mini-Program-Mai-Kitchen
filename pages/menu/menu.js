const app = getApp()
const api = require('../../utils/api')

const CATEGORIES = ['肉', '蔬菜', '海鲜', '汤', '其他', '主食', '饮品']

Page({
  data: {
    loading: true,
    error: '',
    categories: CATEGORIES,
    catHasDish: CATEGORIES.map(() => false),
    sections: [], // [{ cat, catIndex, dishes }]
    activeCat: 0,
    scrollToId: '',
    sideToId: '',
    cartCount: 0,
    showCartPanel: false,
    cartItems: [],
  },

  onShow() {
    this.load()
  },

  onPullDownRefresh() {
    this.load().then(() => wx.stopPullDownRefresh())
  },

  async load() {
    this.setData({ loading: true, error: '' })
    try {
      const dishes = await api.listDishes()
      const available = dishes.filter((dish) => dish.available !== false)
      const paths = available
        .filter((dish) => !dish.cover_url && dish.cover_path)
        .map((dish) => dish.cover_path)
      const urlMap = await api.signedUrlMap(paths, 3600)
      this.urlMap = urlMap
      this.allDishes = available.map((dish) =>
        Object.assign({}, dish, {
          cover: api.coverOf(dish, urlMap),
        }),
      )
      this.setData({ loading: false })
      this.syncCartState()
    } catch (error) {
      this.setData({ loading: false, error: error.message || '加载失败' })
    }
  },

  buildSections() {
    const dishes = this.allDishes || []
    const ids = {}
    app.globalData.cart.forEach((entry) => {
      ids[entry.dish.id] = true
    })
    const grouped = {}
    dishes.forEach((dish) => {
      const cat = CATEGORIES.indexOf(dish.category) >= 0 ? dish.category : '其他'
      if (!grouped[cat]) grouped[cat] = []
      grouped[cat].push(Object.assign({}, dish, { selected: !!ids[dish.id] }))
    })
    const sections = []
    CATEGORIES.forEach((cat, index) => {
      if (grouped[cat] && grouped[cat].length) {
        sections.push({ cat, catIndex: index, dishes: grouped[cat] })
      }
    })
    const catHasDish = CATEGORIES.map((cat) => !!(grouped[cat] && grouped[cat].length))
    return { sections, catHasDish }
  },

  syncCartState() {
    const { sections, catHasDish } = this.buildSections()
    const urlMap = this.urlMap || {}
    const cartItems = app.globalData.cart.map((entry) => {
      const dish = entry.dish
      return {
        dishId: dish.id,
        name: dish.name,
        category: dish.category || '',
        cover: api.coverOf(dish, urlMap),
      }
    })
    this.setData(
      {
        sections,
        catHasDish,
        cartCount: app.globalData.cart.length,
        cartItems,
      },
      () => this.measureSections(),
    )
  },

  measureSections() {
    if (typeof wx.createSelectorQuery === 'function') {
      const query = wx.createSelectorQuery().in(this)
      query.select('.menu-list').boundingClientRect()
      query.selectAll('.cat-banner').boundingClientRect()
      query.exec((res) => {
        if (!res || !res[0] || !res[1]) return
        const listTop = res[0].top
        this.tops = (res[1] || []).map((rect) => rect.top - listTop)
      })
      return
    }
    // 预览模拟环境没有 createSelectorQuery，按布局尺寸估算各分区位置
    this.estimateTops()
  },

  estimateTops() {
    let winWidth = 375
    try {
      const info =
        (typeof wx.getWindowInfo === 'function' && wx.getWindowInfo()) ||
        (typeof wx.getSystemInfoSync === 'function' && wx.getSystemInfoSync()) ||
        {}
      winWidth = info.windowWidth || 375
    } catch (error) {
      winWidth = 375
    }
    const rpx = winWidth / 750
    const BANNER = 110 * rpx // 横幅（含上下留白）
    const ROW = 240 * rpx // 菜品行（图 + 文案 + 按钮）
    const tops = []
    let y = 0
    this.data.sections.forEach((section) => {
      tops.push(y)
      y += BANNER + section.dishes.length * ROW
    })
    this.tops = tops
  },

  onListScroll(event) {
    const tops = this.tops || []
    if (!tops.length) return
    const y = event.detail.scrollTop + 10
    let active = 0
    for (let i = 0; i < tops.length; i += 1) {
      if (tops[i] <= y) active = i
    }
    const section = this.data.sections[active]
    if (!section) return
    if (section.catIndex !== this.data.activeCat) {
      this.setData({ activeCat: section.catIndex, sideToId: `side-${section.catIndex}` })
    }
  },

  onCat(event) {
    const index = Number(event.currentTarget.dataset.index)
    const has = event.currentTarget.dataset.has
    if (!has) {
      wx.showToast({ title: `「${CATEGORIES[index]}」还没有菜，让管理员加几道吧`, icon: 'none' })
      return
    }
    this.setData({ activeCat: index, sideToId: `side-${index}`, scrollToId: '' })
    setTimeout(() => {
      this.setData({ scrollToId: `cat-${index}` })
    }, 20)
  },

  openDish(event) {
    const id = event.currentTarget.dataset.id
    wx.navigateTo({ url: `/pages/dish-detail/dish-detail?id=${id}` })
  },

  toggleWant(event) {
    const id = event.currentTarget.dataset.id
    const dish = (this.allDishes || []).filter((item) => item.id === id)[0]
    if (!dish) return
    if (app.inCart(id)) {
      app.removeFromCart(id)
      wx.showToast({ title: `已移除 ${dish.name}`, icon: 'none' })
    } else {
      app.addToCart(dish)
      wx.showToast({ title: `已加入 ${dish.name}`, icon: 'none' })
    }
    this.syncCartState()
  },

  openCartPanel() {
    this.setData({ showCartPanel: true })
  },

  closeCartPanel() {
    this.setData({ showCartPanel: false })
  },

  removeFromPanel(event) {
    const id = event.currentTarget.dataset.id
    app.removeFromCart(id)
    this.syncCartState()
    if (app.cartCount() === 0) this.closeCartPanel()
  },

  goCart() {
    this.closeCartPanel()
    wx.navigateTo({ url: '/pages/cart/cart' })
  },
})
