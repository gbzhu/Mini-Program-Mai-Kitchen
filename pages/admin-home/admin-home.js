const app = getApp()
const api = require('../../utils/api')
const notify = require('../../utils/notify')

const FILTERS = [
  { key: 'all', label: '全部' },
  { key: 'pending', label: '待接单' },
  { key: 'cooking', label: '做菜中' },
  { key: 'done', label: '已完成' },
]

Page({
  data: {
    loading: true,
    checked: false,
    isAdmin: false,
    filters: FILTERS,
    filter: 'all',
    orders: [],
    pendingCount: 0,
    tip: null,
  },

  timer: null,

  onLoad() {
    this.checkAdmin()
  },

  onShow() {
    if (this.data.isAdmin) this.refresh()
    this.startPoll()
  },

  onHide() {
    this.stopPoll()
  },

  onUnload() {
    this.stopPoll()
  },

  async checkAdmin() {
    try {
      const session = await api.getSession()
      if (!session) {
        this.setData({ checked: true, loading: false })
        wx.showModal({
          title: '请先登录',
          content: '回到「我的」用微信登录后再进后台',
          showCancel: false,
        })
        return
      }
      const isAdmin = await api.isAdmin()
      app.globalData.isAdmin = isAdmin
      this.setData({ checked: true, isAdmin })
      if (!isAdmin) {
        this.setData({ loading: false })
        wx.showModal({
          title: '你不是管理员',
          content: '在「我的」里输入管理口令后就能进后台',
          showCancel: false,
        })
        return
      }
      await this.refresh()
      this.startPoll()
    } catch (error) {
      this.setData({ checked: true, loading: false })
      wx.showToast({ title: error.message || '校验失败', icon: 'none' })
    }
  },

  startPoll() {
    this.stopPoll()
    // 每 8 秒看一眼有没有新订单；新订单会震动 + 顶部横幅提醒
    this.timer = setInterval(() => {
      if (this.data.isAdmin) this.poll()
    }, 8000)
  },

  stopPoll() {
    if (this.timer) {
      clearInterval(this.timer)
      this.timer = null
    }
  },

  async refresh() {
    this.setData({ loading: true })
    try {
      const rows = await api.listOrders(this.data.filter)
      this.setData({ orders: this.renderOrders(rows), loading: false })
    } catch (error) {
      this.setData({ loading: false })
      wx.showToast({ title: error.message || '加载失败', icon: 'none' })
    }
  },

  async poll() {
    try {
      const rows = await api.listOrders('pending')
      const count = rows.length
      const maxId = count ? rows[0].id : 0
      const last = app.globalData.lastNotifiedOrderId || 0

      if (maxId > last) {
        app.setLastNotifiedOrderId(maxId)
        if (last > 0 && count) {
          const order = rows[0]
          wx.vibrateLong()
          this.setData({
            tip: {
              id: order.id,
              from: order.owner_name || '家人',
              text: (order.items || []).map((item) => item.name).join('、'),
            },
          })
        }
      }

      this.setData({ pendingCount: count })
      this.updateBadge(count)

      if (this.data.filter === 'pending') {
        this.setData({ orders: this.renderOrders(rows) })
      } else if (this.data.filter === 'all') {
        this.refresh()
      }
    } catch (error) {
      // 轮询失败不打扰用户，下次继续
    }
  },

  updateBadge(count) {
    try {
      if (count > 0) wx.setTabBarBadge({ index: 2, text: String(count) })
      else wx.removeTabBarBadge({ index: 2 })
    } catch (error) {
      // 没有 tabBar 时忽略
    }
  },

  renderOrders(rows) {
    return rows.map((order) => {
      const items = order.items || []
      return {
        id: order.id,
        time: api.formatTime(order.created_at),
        from: order.owner_name || '家人',
        status: order.status,
        statusText: api.statusText(order.status),
        statusClass:
          order.status === 'done'
            ? 'tag-green'
            : order.status === 'cancelled'
              ? 'tag-gray'
              : '',
        dishText: items.map((item) => `${item.name}×${item.qty}`).join('、'),
        total: items.reduce((sum, item) => sum + (Number(item.qty) || 0), 0),
        note: order.note || '',
        mealTime: order.meal_time || '',
      }
    })
  },

  onFilter(event) {
    this.setData({ filter: event.currentTarget.dataset.key })
    this.refresh()
  },

  openOrder(event) {
    wx.navigateTo({ url: `/pages/admin-order-detail/admin-order-detail?id=${event.currentTarget.dataset.id}` })
  },

  openTip() {
    const tip = this.data.tip
    if (!tip) return
    this.setData({ tip: null })
    wx.navigateTo({ url: `/pages/admin-order-detail/admin-order-detail?id=${tip.id}` })
  },

  closeTip() {
    this.setData({ tip: null })
  },

  async moveStatus(event) {
    const id = Number(event.currentTarget.dataset.id)
    const status = event.currentTarget.dataset.status
    try {
      const order = await api.updateOrderStatus(id, status)

      // 接单 / 做好了：广播给家人微信群；失败不影响状态更新。
      notify.notifyOrderStatus({
        id: order.id,
        ownerName: order.owner_name,
        items: order.items,
        note: order.note,
        mealTime: order.meal_time,
      }, status)

      wx.showToast({ title: '已更新', icon: 'none' })
      this.refresh()
    } catch (error) {
      wx.showToast({ title: error.message || '更新失败', icon: 'none' })
    }
  },

  deleteOrder(event) {
    const id = Number(event.currentTarget.dataset.id)
    wx.showModal({
      title: '删除这单？',
      content: `订单 #${id} 删除后就找不回来了，只有「已完成」和「已取消」的订单能删。`,
      confirmText: '删除',
      confirmColor: '#e05252',
      success: async (res) => {
        if (!res.confirm) return
        try {
          await api.deleteOrder(id)
          wx.showToast({ title: '已删除', icon: 'none' })
          this.refresh()
        } catch (error) {
          wx.showToast({ title: error.message || '删除失败', icon: 'none' })
        }
      },
    })
  },

  goDishes() {
    wx.navigateTo({ url: '/pages/admin-dishes/admin-dishes' })
  },
})
