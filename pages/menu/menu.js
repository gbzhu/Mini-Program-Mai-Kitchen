const app = getApp()
const api = require('../../utils/api')

const CATEGORIES = ['肉', '蔬菜', '海鲜', '汤', '快手菜', '其他', '主食', '饮品', '出去吃']

Page({
  data: {
    loading: true,
    error: '',
    categories: CATEGORIES,
    catHasDish: CATEGORIES.map(() => false),
    catCount: CATEGORIES.map(() => 0),
    sections: [], // [{ cat, catIndex, dishes }]
    activeCat: 0,
    scrollToId: '',
    sideToId: '',
    cartCount: 0,
    showCartPanel: false,
    cartItems: [],
    showDishModal: false,
    modalDish: null,
  },

  onShow() {
    if (this.allDishes) {
      // 从详情、订单等页面返回时先保留当前菜单，只同步选择状态并在后台更新数据。
      this.syncCartState()
      this.load({ silent: true })
      return
    }
    this.load()
  },

  onPullDownRefresh() {
    this.load({ silent: true }).then(() => wx.stopPullDownRefresh())
  },

  async load(options) {
    const silent = !!(options && options.silent && this.allDishes)
    if (!silent) this.setData({ loading: true, error: '' })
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
      this.setData({ loading: false, error: '' })
      this.syncCartState()
    } catch (error) {
      if (!silent) {
        this.setData({ loading: false, error: error.message || '加载失败' })
      }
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
    const catCount = CATEGORIES.map((cat) => (grouped[cat] ? grouped[cat].length : 0))
    return { sections, catHasDish, catCount }
  },

  syncCartState() {
    const { sections, catHasDish, catCount } = this.buildSections()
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
        catCount,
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
    const dish = (this.allDishes || []).filter((item) => item.id === id)[0]
    if (!dish) return
    this.setData({
      showCartPanel: false,
      showDishModal: true,
      modalDish: Object.assign({}, dish, { selected: app.inCart(id) }),
    })
  },

  closeDishModal() {
    this.setData({ showDishModal: false, modalDish: null })
  },

  stopModalTap() {},

  toggleModalWant() {
    const dish = this.data.modalDish
    if (!dish) return
    if (app.inCart(dish.id)) {
      app.removeFromCart(dish.id)
      wx.showToast({ title: `已移除 ${dish.name}`, icon: 'none' })
    } else {
      app.addToCart(dish)
      wx.showToast({ title: `已加入 ${dish.name}`, icon: 'none' })
    }
    this.syncCartState()
    this.setData({ 'modalDish.selected': app.inCart(dish.id) })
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
