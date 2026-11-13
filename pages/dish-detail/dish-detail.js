const app = getApp()
const api = require('../../utils/api')

Page({
  data: {
    id: 0,
    loading: true,
    error: '',
    dish: null,
    cover: '',
    selected: false,
  },

  onLoad(options) {
    this.setData({ id: Number(options.id) || 0 })
    this.load()
  },

  async load() {
    this.setData({ loading: true, error: '' })
    try {
      const dish = await api.getDish(this.data.id)
      if (!dish) {
        this.setData({ loading: false, error: '没有找到这道菜' })
        return
      }

      let cover = dish.cover_url || ''

      // 老数据里可能有云存储路径（只有登录用户看得到），存表里的图优先
      if (!cover && dish.cover_path) {
        cover = await api.signedUrl(dish.cover_path, 3600)
      }

      this.setData({
        loading: false,
        dish,
        cover,
        selected: app.inCart(dish.id),
      })
    } catch (error) {
      this.setData({ loading: false, error: error.message || '加载失败' })
    }
  },

  toggleWant() {
    const dish = this.data.dish
    if (!dish) return
    if (app.inCart(dish.id)) {
      app.removeFromCart(dish.id)
      this.setData({ selected: false })
      wx.showToast({ title: `已移除 ${dish.name}`, icon: 'none' })
    } else {
      app.addToCart(dish)
      this.setData({ selected: true })
      wx.showToast({ title: `已加入 ${dish.name}`, icon: 'none' })
    }
  },

  goCart() {
    wx.navigateTo({ url: '/pages/cart/cart' })
  },
})
