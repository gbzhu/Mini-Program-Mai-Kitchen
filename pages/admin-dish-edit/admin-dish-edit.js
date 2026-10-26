const app = getApp()
const api = require('../../utils/api')

const CATEGORIES = ['肉', '蔬菜', '海鲜', '汤', '其他', '主食', '饮品']
const PLATFORMS = ['小红书', 'B站', '其他']

let seq = 0
function nextKey(prefix) {
  seq += 1
  return `${prefix}${seq}`
}
function platformIndexOf(sourceTitle) {
  const title = String(sourceTitle || '')
  if (title.indexOf('小红书') >= 0) return 0
  if (title.indexOf('B站') >= 0 || title.indexOf('b站') >= 0) return 1
  return 2
}

function rowIngredient(source) {
  const row = source || { name: '', amount: '' }
  return { key: nextKey('i'), name: row.name || '', amount: row.amount || '' }
}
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
    video_path: '',
    video_url: '',
    video_cover_path: '',
    source_title: '',
    source_url: '',
    available: true,
    sort: 0,
  }
}

Page({
  data: {
    isNew: true,
    form: emptyForm(),
    ingredients: [rowIngredient()],
    steps: [],
    categories: CATEGORIES,
    categoryIndex: 0,
    platforms: PLATFORMS,
    platformIndex: 0,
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
          video_path: dish.video_path || '',
          video_url: dish.video_url || '',
          video_cover_path: dish.video_cover_path || '',
          source_title: dish.source_title || '',
          source_url: dish.source_url || '',
          available: dish.available !== false,
          sort: dish.sort || 0,
        },
        ingredients: (dish.ingredients || []).length
          ? dish.ingredients.map(rowIngredient)
          : [rowIngredient()],
        steps: dish.steps || [],
        coverLocal: dish.cover_url || '',
        categoryIndex: Math.max(0, CATEGORIES.indexOf(dish.category || '其他')),
        platformIndex: platformIndexOf(dish.source_title),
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
    this.setData({ [`form.${field}`]: event.detail.value })
  },

  onSwitch(event) {
    this.setData({ 'form.available': event.detail.value })
  },

  onCategory(event) {
    const index = Number(event.detail.value)
    this.setData({ categoryIndex: index, 'form.category': CATEGORIES[index] })
  },

  onPlatform(event) {
    const index = Number(event.detail.value)
    this.setData({ platformIndex: index })
  },

  addIngredient() {
    this.data.ingredients.push(rowIngredient())
    this.setData({ ingredients: this.data.ingredients })
  },

  onIngredient(event) {
    const index = Number(event.currentTarget.dataset.index)
    const field = event.currentTarget.dataset.field
    this.setData({ [`ingredients[${index}].${field}`]: event.detail.value })
  },

  removeIngredient(event) {
    const index = Number(event.currentTarget.dataset.index)
    this.data.ingredients.splice(index, 1)
    this.setData({
      ingredients: this.data.ingredients.length ? this.data.ingredients : [rowIngredient()],
    })
  },

  chooseCover() {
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

    const ingredients = this.data.ingredients
      .filter((item) => item.name && item.name.trim())
      .map((item) => ({ name: item.name.trim(), amount: (item.amount || '').trim() || '适量' }))
    const steps = this.data.steps || []

    this.setData({ saving: true })
    wx.showLoading({ title: '保存中' })
    try {
      await api.saveDish(
        Object.assign({}, form, {
          ingredients,
          steps,
          source_title: PLATFORMS[this.data.platformIndex],
        }),
      )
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
