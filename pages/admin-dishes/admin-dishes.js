const app = getApp()
const api = require('../../utils/api')

Page({
  data: {
    loading: true,
    dishes: [],
  },

  onShow() {
    this.load()
  },

  onPullDownRefresh() {
    this.load().then(() => wx.stopPullDownRefresh())
  },

  async load() {
    this.setData({ loading: true })
    try {
      const dishes = await api.listDishes()
      const paths = dishes
        .filter((dish) => !dish.cover_url && dish.cover_path)
        .map((dish) => dish.cover_path)
      const urlMap = await api.signedUrlMap(paths, 3600)
      const list = dishes.map((dish) =>
        Object.assign({}, dish, {
          cover: api.coverOf(dish, urlMap),
          hasVideo: !!dish.video_path || !!dish.video_url,
        }),
      )
      this.setData({ dishes: list, loading: false })
    } catch (error) {
      this.setData({ loading: false })
      wx.showToast({ title: error.message || '加载失败', icon: 'none' })
    }
  },

  create() {
    wx.navigateTo({ url: '/pages/admin-dish-edit/admin-dish-edit' })
  },

  edit(event) {
    wx.navigateTo({ url: `/pages/admin-dish-edit/admin-dish-edit?id=${event.currentTarget.dataset.id}` })
  },

  async toggle(event) {
    const id = event.currentTarget.dataset.id
    const dish = this.data.dishes.filter((item) => item.id === id)[0]
    if (!dish) return
    try {
      await api.saveDish(Object.assign({}, dish, { available: !dish.available }))
      this.load()
    } catch (error) {
      wx.showToast({ title: error.message || '更新失败', icon: 'none' })
    }
  },

  remove(event) {
    const id = event.currentTarget.dataset.id
    wx.showModal({
      title: '删除这道菜？',
      content: '删除后点餐页就看不到了，已经下的订单不受影响',
      success: async (res) => {
        if (!res.confirm) return
        try {
          await api.deleteDish(id)
          wx.showToast({ title: '已删除', icon: 'none' })
          this.load()
        } catch (error) {
          wx.showToast({ title: error.message || '删除失败', icon: 'none' })
        }
      },
    })
  },
})
