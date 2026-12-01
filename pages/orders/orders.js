const app = getApp()
const api = require('../../utils/api')
const notify = require('../../utils/notify')

Page({
  data: {
    loading: true,
    needLogin: false,
    orders: [],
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
      const session = await api.getSession()
      if (!session) {
        this.setData({ loading: false, needLogin: true, orders: [] })
        return
      }
      const rows = await api.listOrders('all')
      const orders = rows.map((order) => ({
        id: order.id,
        time: api.formatTime(order.created_at),
        status: order.status,
        statusText: api.statusText(order.status),
        statusClass: order.status === 'done' ? 'tag-green' : order.status === 'cancelled' ? 'tag-gray' : '',
        dishText: (order.items || []).map((item) => `${item.name}×${item.qty}`).join('、'),
        note: order.note || '',
        mealTime: order.meal_time || '',
        items: order.items || [],
      }))
      this.setData({ loading: false, needLogin: false, orders })
    } catch (error) {
      this.setData({ loading: false, needLogin: true })
      wx.showToast({ title: error.message || '加载失败', icon: 'none' })
    }
  },

  goLogin() {
    wx.navigateTo({ url: '/pages/login/login' })
  },

  goMenu() {
    wx.switchTab({ url: '/pages/menu/menu' })
  },

  async cancelOrder(event) {
    const id = Number(event.currentTarget.dataset.id)
    try {
      const order = await api.updateOrderStatus(id, 'cancelled')

      // 取消成功后同步推一条微信通知给管理员；失败不影响取消主流程。
      notify.notifyCancelOrder({
        id: order.id,
        ownerName: order.owner_name,
        items: order.items,
        note: order.note,
        mealTime: order.meal_time,
        cancelledAt: api.formatTime(order.updated_at),
      })

      wx.showToast({ title: '已取消', icon: 'none' })
      this.load()
    } catch (error) {
      wx.showToast({ title: error.message || '取消失败', icon: 'none' })
    }
  },

  // 同样的再来一单：把这单的菜重新放进购物车（下架的会自动跳过）
  async reorder(event) {
    const id = Number(event.currentTarget.dataset.id)
    const order = this.data.orders.filter((item) => item.id === id)[0]
    if (!order || !order.items.length) return
    if (order.status !== 'done' && order.status !== 'cancelled') {
      wx.showToast({ title: '完成的订单才能再来一单', icon: 'none' })
      return
    }
    if (this.reordering) return
    this.reordering = true
    wx.showLoading({ title: '正在加菜' })
    try {
      const ids = order.items
        .map((item) => item.dish_id)
        .filter((item) => typeof item === 'number')
      const dishes = await api.getDishesByIds(ids)
      const available = dishes.filter((dish) => dish.available !== false)
      if (!available.length) {
        wx.hideLoading()
        wx.showToast({ title: '这单的菜都下架了', icon: 'none' })
        return
      }
      available.forEach((dish) => app.addToCart(dish))
      wx.hideLoading()
      const skipped = order.items.length - available.length
      if (skipped > 0) wx.showToast({ title: `已加入，${skipped} 道菜已下架`, icon: 'none' })
      wx.navigateTo({ url: '/pages/cart/cart' })
    } catch (error) {
      wx.hideLoading()
      wx.showToast({ title: error.message || '再来一单失败', icon: 'none' })
    } finally {
      this.reordering = false
    }
  },
})
