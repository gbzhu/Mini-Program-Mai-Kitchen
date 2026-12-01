const app = getApp()
const api = require('../../utils/api')
const notify = require('../../utils/notify')

const MEALS = ['早餐', '午餐', '晚餐']
const QUICK_NOTES = ['不要香菜', '不要葱', '少量葱', '来点垃圾肠']
const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']

Page({
  data: {
    items: [],
    total: 0,
    note: '',
    quickNotes: QUICK_NOTES,
    meals: MEALS,
    timeMode: 'asap', // asap 尽快 | plan 选时间
    dayChoice: '今天', // 今天 | 明天 | 自选
    today: '',
    customDate: '',
    customDateText: '',
    mealIndex: 1, // 默认午餐
    packLunch: false,
    showDatePicker: false,
    dateOptions: [],
    tempDateIndex: 0,
    submitting: false,
  },

  onLoad() {
    const now = new Date()
    const pad = (n) => (n < 10 ? `0${n}` : `${n}`)
    const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`

    // 未来 7 天的可选日期
    const dateOptions = []
    for (let i = 0; i < 7; i += 1) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i)
      const value = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
      let label = `${d.getMonth() + 1}月${d.getDate()}日 ${WEEKDAYS[d.getDay()]}`
      if (i === 0) label += '（今天）'
      if (i === 1) label += '（明天）'
      dateOptions.push({ value, label })
    }

    this.setData({ today, customDate: today, dateOptions })
  },

  onShow() {
    this.render()
  },

  render() {
    const cart = app.globalData.cart
    const paths = cart
      .map((item) => (!item.dish.cover_url && item.dish.cover_path) || '')
      .filter((item) => !!item)
    api
      .signedUrlMap(paths, 3600)
      .then((urlMap) => {
        const items = cart.map((entry) => {
          const dish = entry.dish
          return {
            dishId: dish.id,
            name: dish.name,
            category: dish.category || '',
            cover: api.coverOf(dish, urlMap),
          }
        })
        this.setData({ items, total: items.length })
      })
      .catch(() => {
        const items = cart.map((entry) => ({
          dishId: entry.dish.id,
          name: entry.dish.name,
          category: entry.dish.category || '',
          cover: entry.dish.cover_url || '',
        }))
        this.setData({ items, total: items.length })
      })
  },

  removeItem(event) {
    const dishId = event.currentTarget.dataset.id
    app.removeFromCart(dishId)
    this.render()
  },

  onNote(event) {
    this.setData({ note: event.detail.value })
  },

  addQuickNote(event) {
    const text = event.currentTarget.dataset.text
    const note = this.data.note.trim()
    if (note.indexOf(text) !== -1) {
      wx.showToast({ title: `「${text}」已经加上了`, icon: 'none' })
      return
    }
    const merged = note ? `${note.replace(/[、，,\s]+$/, '')}、${text}` : text
    this.setData({ note: merged })
  },

  togglePack() {
    this.setData({ packLunch: !this.data.packLunch })
  },

  buildNote() {
    const parts = []
    if (this.data.packLunch) parts.push('打包工作餐')
    const text = this.data.note.trim()
    if (text) parts.push(text)
    return parts.join('、')
  },

  onAsap() {
    this.setData({ timeMode: 'asap' })
  },

  onPlan() {
    this.setData({ timeMode: 'plan' })
  },

  onDay(event) {
    this.setData({ dayChoice: event.currentTarget.dataset.day })
  },

  openDatePicker() {
    const options = this.data.dateOptions
    let index = options.findIndex((item) => item.value === this.data.customDate)
    if (index < 0) index = 0
    this.setData({ showDatePicker: true, tempDateIndex: index })
  },

  closeDatePicker() {
    this.setData({ showDatePicker: false })
  },

  onPickDate(event) {
    this.setData({ tempDateIndex: Number(event.currentTarget.dataset.index) })
  },

  confirmDatePicker() {
    const picked = this.data.dateOptions[this.data.tempDateIndex]
    if (!picked) {
      this.closeDatePicker()
      return
    }
    const parts = picked.value.split('-')
    this.setData({
      showDatePicker: false,
      dayChoice: '自选',
      customDate: picked.value,
      customDateText: `${Number(parts[1])}月${Number(parts[2])}日`,
    })
  },

  onMeal(event) {
    this.setData({ mealIndex: Number(event.currentTarget.dataset.index) })
  },

  mealTimeText() {
    if (this.data.timeMode === 'asap') return '尽快'
    const day =
      this.data.dayChoice === '自选'
        ? this.data.customDateText || '未选日期'
        : this.data.dayChoice
    return `${day} ${MEALS[this.data.mealIndex]}`
  },

  goMenu() {
    wx.switchTab({ url: '/pages/menu/menu' })
  },

  async submit() {
    if (this.data.submitting) return
    if (!this.data.items.length) {
      wx.showToast({ title: '先选几道菜吧', icon: 'none' })
      return
    }

    this.setData({ submitting: true })
    wx.showLoading({ title: '正在下单' })
    try {
      let session = await api.getSession()
      if (!session) {
        session = await api.signInWithWechat()
        app.globalData.session = session
      }

      const items = app.globalData.cart.map((entry) => ({
        dish_id: entry.dish.id,
        name: entry.dish.name,
        qty: 1,
        category: entry.dish.category,
        cover_path: entry.dish.cover_path || null,
        cover_url: entry.dish.cover_url || null,
      }))

      const profile = wx.getStorageSync('userProfile') || {}
      const order = await api.createOrder({
        items,
        note: this.buildNote(),
        mealTime: this.mealTimeText(),
        ownerName: profile.nickName || (session.user && session.user.name) || '',
      })

      // 下单成功后推一条微信通知给管理员；失败不影响下单主流程。
      notify.notifyNewOrder({
        id: order.id,
        ownerName: order.owner_name,
        items,
        note: order.note,
        mealTime: order.meal_time,
        createdAt: api.formatTime(order.created_at),
      })

      app.clearCart()
      wx.hideLoading()
      wx.showModal({
        title: '下单成功',
        content: '已经通知厨房啦，可以在「我的订单」里看进度',
        showCancel: false,
        confirmText: '好的',
        success() {
          wx.switchTab({ url: '/pages/orders/orders' })
        },
      })
      return order
    } catch (error) {
      wx.hideLoading()
      wx.showModal({
        title: '下单没成功',
        content: error.message || '请稍后再试',
        showCancel: false,
      })
      return null
    } finally {
      this.setData({ submitting: false })
    }
  },
})
