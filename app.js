const api = require('./utils/api')

App({
  globalData: {
    cart: [], // [{ dish, qty }]
    session: null,
    isAdmin: false,
    lastNotifiedOrderId: 0,
  },

  onLaunch() {
    const cached = wx.getStorageSync('lastNotifiedOrderId')
    this.globalData.lastNotifiedOrderId = typeof cached === 'number' ? cached : 0

    api
      .getSession()
      .then((session) => {
        this.globalData.session = session
        if (!session) return null
        return api.isAdmin().then((isAdmin) => {
          this.globalData.isAdmin = !!isAdmin
        })
      })
      .catch(() => {})
  },

  // 真机白屏排查：任何未捕获的 JS 错误都直接弹出来，不用开 vConsole 也能看到原因
  onError(message) {
    try {
      wx.showModal({
        title: '小程序启动出错了',
        content: String(message || '未知错误').slice(0, 500),
        showCancel: false,
        confirmText: '知道了',
      })
    } catch (error) {
      // 忽略
    }
  },

  cartCount() {
    return this.globalData.cart.length
  },

  inCart(dishId) {
    return this.globalData.cart.some((item) => item.dish.id === dishId)
  },

  addToCart(dish) {
    if (this.inCart(dish.id)) return
    this.globalData.cart.push({ dish, qty: 1 })
  },

  removeFromCart(dishId) {
    this.globalData.cart = this.globalData.cart.filter((item) => item.dish.id !== dishId)
  },

  clearCart() {
    this.globalData.cart = []
  },

  setLastNotifiedOrderId(id) {
    this.globalData.lastNotifiedOrderId = id
    wx.setStorageSync('lastNotifiedOrderId', id)
  },
})
