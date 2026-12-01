const app = getApp()
const api = require('../../utils/api')

const CATEGORIES = ['肉', '蔬菜', '海鲜', '汤', '快手菜', '其他', '主食', '饮品', '出去吃']
const INSPIRATION_SOURCES = ['小红书', 'B站', '皮大厨私房菜', '品鉴官']

function emptyForm() {
  return {
    id: 0,
    name: '',
    category: '肉',
    summary: '',
    difficulty: '简单',
    minutes: 20,
    cover_path: '',
    cover_url: '',
    source_title: '',
    available: true,
    sort: 0,
  }
}

Page({
  data: {
    isNew: true,
    form: emptyForm(),
    legacyContent: {
      ingredients: [],
      steps: [],
      video_path: '',
      video_url: '',
      video_cover_path: '',
      tutorial_images: [],
      show_video_tutorial: true,
      show_image_tutorial: true,
      source_url: '',
    },
    categories: CATEGORIES,
    categoryIndex: 0,
    inspirationSources: INSPIRATION_SOURCES,
    coverLocal: '',
    saving: false,
    uploadingCover: false,
  },

  onLoad(options) {
    const id = Number(options.id) || 0
    if (!id) {
      this.setData({ isNew: true })
      return
    }
    this.setData({ isNew: false, 'form.id': id })
    this.load(id)
  },

  async load(id) {
    wx.showLoading({ title: '加载中' })
    try {
      const dish = await api.getDish(id)
      if (!dish) {
        wx.hideLoading()
        wx.showToast({ title: '菜品不存在', icon: 'none' })
        return
      }
      this.setData({
        form: {
          id: dish.id,
          name: dish.name || '',
          category: CATEGORIES.indexOf(dish.category) >= 0 ? dish.category : '其他',
          summary: dish.summary || '',
          difficulty: dish.difficulty || '简单',
          minutes: dish.minutes || 20,
          cover_path: dish.cover_path || '',
          cover_url: dish.cover_url || '',
          source_title: INSPIRATION_SOURCES.indexOf(dish.source_title) >= 0 ? dish.source_title : '',
          available: dish.available !== false,
          sort: dish.sort || 0,
        },
        legacyContent: {
          ingredients: dish.ingredients || [],
          steps: dish.steps || [],
          video_path: dish.video_path || '',
          video_url: dish.video_url || '',
          video_cover_path: dish.video_cover_path || '',
          tutorial_images: Array.isArray(dish.tutorial_images) ? dish.tutorial_images : [],
          show_video_tutorial: dish.show_video_tutorial !== false,
          show_image_tutorial: dish.show_image_tutorial !== false,
          source_url: dish.source_url || '',
        },
        coverLocal: dish.cover_url || '',
        categoryIndex: Math.max(0, CATEGORIES.indexOf(dish.category || '其他')),
      })
      if (dish.cover_path) {
        const url = await api.signedUrl(dish.cover_path, 3600)
        if (url) this.setData({ coverLocal: url })
      }
    } catch (error) {
      wx.showToast({ title: error.message || '加载失败', icon: 'none' })
    } finally {
      wx.hideLoading()
    }
  },

  onInput(event) {
    const field = event.currentTarget.dataset.field
    const value = event.detail.value
    this.setData({ [`form.${field}`]: value })
  },

  onSwitch(event) {
    this.setData({ 'form.available': event.detail.value })
  },

  onCategory(event) {
    const index = Number(event.detail.value)
    this.setData({ categoryIndex: index, 'form.category': CATEGORIES[index] })
  },

  selectInspiration(event) {
    const source = event.currentTarget.dataset.source
    if (INSPIRATION_SOURCES.indexOf(source) < 0) return
    this.setData({ 'form.source_title': source })
  },

  chooseCover() {
    wx.requirePrivacyAuthorize({
      success: () => this._doChooseCover(),
      fail: () => wx.showToast({ title: '需要授权后才能选择图片', icon: 'none' }),
    })
  },

  _doChooseCover() {
    wx.chooseMedia({
      count: 1,
      mediaType: ['image'],
      sourceType: ['album', 'camera'],
      sizeType: ['compressed'],
      success: async (res) => {
        const file = res.tempFiles[0]
        this.setData({ uploadingCover: true })
        wx.showLoading({ title: '处理图片' })
        try {
          // 压缩后直接存进菜品表，这样不登录的家人也能看到最新的图
          const dataUrl = await api.imageToDataUrl(file.tempFilePath)
          this.setData({
            'form.cover_url': dataUrl,
            'form.cover_path': '',
            coverLocal: dataUrl,
          })
          wx.showToast({ title: '图片已更新，记得保存', icon: 'none' })
        } catch (error) {
          wx.showToast({ title: error.message || '图片处理失败', icon: 'none' })
        } finally {
          wx.hideLoading()
          this.setData({ uploadingCover: false })
        }
      },
    })
  },

  async save() {
    if (this.data.saving) return
    const form = this.data.form
    if (!form.name.trim()) {
      wx.showToast({ title: '先填菜名', icon: 'none' })
      return
    }

    this.setData({ saving: true })
    wx.showLoading({ title: '保存中' })
    try {
      await api.saveDish(Object.assign({}, form, this.data.legacyContent))
      wx.hideLoading()
      wx.showToast({ title: '已保存', icon: 'none' })
      setTimeout(() => wx.navigateBack(), 600)
    } catch (error) {
      wx.hideLoading()
      wx.showModal({ title: '保存失败', content: error.message || '请稍后再试', showCancel: false })
    } finally {
      this.setData({ saving: false })
    }
  },
})
