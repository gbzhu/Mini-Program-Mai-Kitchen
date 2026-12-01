const app = getApp()
const api = require('../../utils/api')
const notify = require('../../utils/notify')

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
      })
      const urlMap = await api.signedUrlMap(paths, 3600)

      const dishMap = {}
      dishes.forEach((dish) => {
        dishMap[dish.id] = dish
      })

      const detail = items.map((item, position) => {
        const dish = dishMap[item.dish_id] || { name: item.name }
        return {
          id: dish.id || 0,
          key: `d${position}`,
          name: dish.name || item.name,
          qty: item.qty,
          category: dish.category || '',
          inspirationSource: dish.source_title || '',
          cover: api.coverOf(dish, urlMap),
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

      // 接单 / 做好了：广播给家人微信群；失败不影响状态更新。
      notify.notifyOrderStatus({
        id: order.id,
        ownerName: order.owner_name,
        items: order.items,
        note: order.note,
        mealTime: order.meal_time,
      }, status)

      wx.showToast({ title: '已更新', icon: 'none' })
    } catch (error) {
      wx.showToast({ title: error.message || '更新失败', icon: 'none' })
    }
  },
})
