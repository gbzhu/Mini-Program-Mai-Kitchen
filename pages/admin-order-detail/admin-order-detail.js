const app = getApp()
const api = require('../../utils/api')

Page({
  data: {
    id: 0,
    loading: true,
    error: '',
    order: null,
    dishes: [],
  },

  onLoad(options) {
    this.setData({ id: Number(options.id) || 0 })
    this.load()
  },

  async load() {
    this.setData({ loading: true, error: '' })
    try {
      const order = await api.getOrder(this.data.id)
      if (!order) {
        this.setData({ loading: false, error: '订单不存在或没有权限查看' })
        return
      }

      const items = order.items || []
      const dishes = await api.getDishesByIds(items.map((item) => item.dish_id))

      const paths = []
      dishes.forEach((dish) => {
        if (!dish.cover_url && dish.cover_path) paths.push(dish.cover_path)
        if (dish.video_path) paths.push(dish.video_path)
        if (dish.video_cover_path) paths.push(dish.video_cover_path)
      })
      const urlMap = await api.signedUrlMap(paths, 3600)

      const dishMap = {}
      dishes.forEach((dish) => {
        dishMap[dish.id] = dish
      })

      const detail = items.map((item, position) => {
        const dish = dishMap[item.dish_id] || { name: item.name, ingredients: [], steps: [] }
        const videoSrc = dish.video_path ? urlMap[dish.video_path] || '' : dish.video_url || ''
        const cover = api.coverOf(dish, urlMap)
        return {
          id: dish.id || 0,
          key: `d${position}`,
          name: dish.name || item.name,
          qty: item.qty,
          category: dish.category || '',
          minutes: dish.minutes || 0,
          difficulty: dish.difficulty || '',
          cover,
          videoSrc,
          videoPoster: (dish.video_cover_path && urlMap[dish.video_cover_path]) || cover,
          hasVideo: !!videoSrc,
          ingredients: (dish.ingredients || []).map((ing, index) => Object.assign({}, ing, { key: `i${index}` })),
          steps: (dish.steps || []).map((step, index) => Object.assign({}, step, { key: `s${index}` })),
          source_url: dish.source_url || '',
          source_title: dish.source_title || '',
        }
      })

      this.setData({
        loading: false,
        order: {
          id: order.id,
          time: api.formatTime(order.created_at),
          from: order.owner_name || '家人',
          status: order.status,
          statusText: api.statusText(order.status),
          note: order.note || '',
          mealTime: order.meal_time || '',
        },
        dishes: detail,
      })
    } catch (error) {
      this.setData({ loading: false, error: error.message || '加载失败' })
    }
  },

  async moveStatus(event) {
    const status = event.currentTarget.dataset.status
    try {
      const order = await api.updateOrderStatus(this.data.id, status)
      this.setData({ 'order.statusText': api.statusText(order.status), 'order.status': order.status })
      wx.showToast({ title: '已更新', icon: 'none' })
    } catch (error) {
      wx.showToast({ title: error.message || '更新失败', icon: 'none' })
    }
  },

  openTutorial(event) {
    const url = event.currentTarget.dataset.url || ''
    const name = event.currentTarget.dataset.name || '教程链接'
    if (!url) return
    wx.setClipboardData({
      data: url,
      success() {
        wx.showModal({
          title: `${name} 教程`,
          content: `链接已复制到剪贴板：\n${url}\n\n微信里小程序没法直接唤起浏览器，请切到手机浏览器（Safari / Chrome），在地址栏长按「粘贴并前往」就能打开这个教程。`,
          confirmText: '再复制一次',
          cancelText: '知道了',
          success(res) {
            if (res.confirm) wx.setClipboardData({ data: url })
          },
        })
      },
    })
  },
})
