const app = getApp()
const api = require('../../utils/api')

const CATEGORIES = ['肉', '蔬菜', '海鲜', '汤', '快手菜', '其他', '主食', '饮品', '出去吃']
const ROW_RPX = 190
const DRAG_SPEED = 1.7

function getRowHeight() {
  try {
    const info =
      (typeof wx.getWindowInfo === 'function' && wx.getWindowInfo()) ||
      (typeof wx.getSystemInfoSync === 'function' && wx.getSystemInfoSync()) ||
      {}
    return (ROW_RPX * (info.windowWidth || 375)) / 750
  } catch (error) {
    return ROW_RPX / 2
  }
}

Page({
  data: {
    loading: true,
    dishes: [],
    groups: [],
    categoryShortcuts: [],
    activeCategory: '全部',
    itemHeight: ROW_RPX / 2,
    sorting: false,
  },

  onLoad() {
    this.rowHeight = getRowHeight()
    this.setData({ itemHeight: this.rowHeight })
  },

  onShow() {
    if (this.data.sorting) return
    this.load()
  },

  onPullDownRefresh() {
    this.load().then(() => wx.stopPullDownRefresh())
  },

  onPageScroll(event) {
    this.pageScrollTop = event.scrollTop || 0
  },

  buildGroups(dishes) {
    const grouped = {}
    CATEGORIES.forEach((category) => {
      grouped[category] = []
    })
    dishes.forEach((dish) => {
      const category = CATEGORIES.indexOf(dish.category) >= 0 ? dish.category : '其他'
      grouped[category].push(dish)
    })
    return CATEGORIES.filter((category) => grouped[category].length).map((category) => {
      const items = grouped[category].map((dish, index) =>
        Object.assign({}, dish, {
          y: index * this.rowHeight,
          dragging: false,
        }),
      )
      return {
        category,
        anchorIndex: CATEGORIES.indexOf(category),
        items,
        areaHeight: items.length * this.rowHeight,
      }
    })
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
        }),
      )
      const categoryCounts = {}
      list.forEach((dish) => {
        const category = CATEGORIES.indexOf(dish.category) >= 0 ? dish.category : '其他'
        categoryCounts[category] = (categoryCounts[category] || 0) + 1
      })
      const categoryShortcuts = CATEGORIES.filter((category) => categoryCounts[category]).map((category) => ({
        name: category,
        count: categoryCounts[category],
      }))
      this.setData({
        dishes: list,
        groups: this.buildGroups(list),
        categoryShortcuts,
        activeCategory: '全部',
        loading: false,
      })
    } catch (error) {
      this.setData({ loading: false })
      wx.showToast({ title: error.message || '加载失败', icon: 'none' })
    }
  },

  jumpToCategory(event) {
    if (this.data.sorting) return
    const category = event.currentTarget.dataset.category || '全部'
    this.setData({ activeCategory: category }, () => {
      if (category === '全部') {
        wx.pageScrollTo({ scrollTop: 0, duration: 280 })
        return
      }
      const query = wx.createSelectorQuery().in(this)
      const group = this.data.groups.filter((item) => item.category === category)[0]
      if (!group) return
      query.select(`#category-${group.anchorIndex}`).boundingClientRect()
      query.selectViewport().scrollOffset()
      query.exec((result) => {
        const rect = result && result[0]
        const viewport = result && result[1]
        if (!rect || !viewport) return
        const shortcutOffset = 128
        const scrollTop = Math.max(0, viewport.scrollTop + rect.top - shortcutOffset)
        wx.pageScrollTo({ scrollTop, duration: 280 })
      })
    })
  },

  create() {
    wx.navigateTo({ url: '/pages/admin-dish-edit/admin-dish-edit' })
  },

  edit(event) {
    wx.navigateTo({ url: `/pages/admin-dish-edit/admin-dish-edit?id=${event.currentTarget.dataset.id}` })
  },

  findDish(id) {
    return this.data.dishes.filter((item) => item.id === id)[0]
  },

  async toggle(event) {
    const id = event.currentTarget.dataset.id
    const dish = this.findDish(id)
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

  startDrag(event) {
    if (this.data.sorting) return
    const groupIndex = Number(event.currentTarget.dataset.group)
    const itemIndex = Number(event.currentTarget.dataset.index)
    const group = this.data.groups[groupIndex]
    if (!group || !group.items[itemIndex] || group.items.length < 2) return
    const touch =
      (event.touches && event.touches[0]) ||
      (event.changedTouches && event.changedTouches[0])
    this.dragState = {
      groupIndex,
      itemIndex,
      y: itemIndex * this.rowHeight,
      startY: touch ? touch.clientY : 0,
      startScrollTop: this.pageScrollTop || 0,
      originY: itemIndex * this.rowHeight,
    }
    this.setData({
      [`groups[${groupIndex}].items[${itemIndex}].dragging`]: true,
    })
    if (typeof wx.vibrateShort === 'function') wx.vibrateShort({ type: 'light' })
  },

  onDragMove(event) {
    if (!this.dragState) return
    const touch = event.touches && event.touches[0]
    if (!touch) return
    const state = this.dragState
    const group = this.data.groups[state.groupIndex]
    if (!group) return
    const maxY = Math.max(0, (group.items.length - 1) * this.rowHeight)
    const fingerDelta = (touch.clientY - state.startY) * DRAG_SPEED
    const scrollDelta = (this.pageScrollTop || 0) - state.startScrollTop
    const y = Math.max(0, Math.min(maxY, state.originY + fingerDelta + scrollDelta))
    state.y = y
    this.setData({ [`groups[${state.groupIndex}].items[${state.itemIndex}].y`]: y })
  },

  finishDrag() {
    const state = this.dragState
    if (!state) return
    this.dragState = null
    const groups = this.data.groups.slice()
    const group = Object.assign({}, groups[state.groupIndex])
    const items = group.items.slice()
    const maxIndex = items.length - 1
    const targetIndex = Math.max(0, Math.min(maxIndex, Math.round(state.y / this.rowHeight)))
    const moved = items.splice(state.itemIndex, 1)[0]
    items.splice(targetIndex, 0, moved)
    group.items = items.map((item, index) =>
      Object.assign({}, item, {
        y: index * this.rowHeight,
        dragging: false,
      }),
    )
    groups[state.groupIndex] = group
    this.setData({ groups })
    if (targetIndex !== state.itemIndex) this.saveGroupOrder(state.groupIndex)
  },

  async saveGroupOrder(groupIndex) {
    if (this.data.sorting) return
    const group = this.data.groups[groupIndex]
    if (!group) return
    this.setData({ sorting: true })
    wx.showLoading({ title: '保存排序' })
    try {
      await Promise.all(
        group.items.map((dish, index) => api.updateDishSort(dish.id, (index + 1) * 10)),
      )
      const sortMap = {}
      group.items.forEach((dish, index) => {
        sortMap[dish.id] = (index + 1) * 10
      })
      const dishes = this.data.dishes.map((dish) =>
        sortMap[dish.id] ? Object.assign({}, dish, { sort: sortMap[dish.id] }) : dish,
      )
      this.setData({ dishes })
      wx.showToast({ title: '顺序已保存', icon: 'none' })
    } catch (error) {
      wx.showToast({ title: error.message || '排序保存失败', icon: 'none' })
      await this.load()
    } finally {
      wx.hideLoading()
      this.setData({ sorting: false })
    }
  },
})
