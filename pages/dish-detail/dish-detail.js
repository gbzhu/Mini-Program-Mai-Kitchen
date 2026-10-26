const app = getApp()
const api = require('../../utils/api')

Page({
  data: {
    id: 0,
    loading: true,
    error: '',
    dish: null,
    cover: '',
    videoSrc: '',
    videoPoster: '',
    hasVideo: false,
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
      let videoSrc = dish.video_url || ''
      let videoPoster = ''

      // 老数据里可能有云存储路径（只有登录用户看得到），存表里的图优先
      if (!cover && dish.cover_path) {
        cover = await api.signedUrl(dish.cover_path, 3600)
      }
      if (dish.video_path) {
        videoSrc = await api.signedUrl(dish.video_path, 3600)
      }
      if (dish.video_cover_path) {
        videoPoster = await api.signedUrl(dish.video_cover_path, 3600)
      }
      if (!videoPoster) videoPoster = cover

      const viewDish = Object.assign({}, dish, {
        ingredients: (dish.ingredients || []).map((item, index) => Object.assign({}, item, { key: `i${index}` })),
        steps: (dish.steps || []).map((item, index) => Object.assign({}, item, { key: `s${index}` })),
      })

      this.setData({
        loading: false,
        dish: viewDish,
        cover,
        videoSrc,
        videoPoster,
        hasVideo: !!videoSrc,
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

  openTutorial() {
    const dish = this.data.dish
    if (!dish || !dish.source_url) return
    const url = dish.source_url
    const title = dish.source_title || '教程链接'
    wx.setClipboardData({
      data: url,
      success() {
        wx.showModal({
          title: `${title} 教程`,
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

  onVideoError() {
    wx.showToast({ title: '视频没能加载，可以让管理员重新上传或换直链', icon: 'none' })
  },
})
