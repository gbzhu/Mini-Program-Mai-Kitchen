const app = getApp()
const api = require('../../utils/api')

Page({
  data: {
    oldPass: '',
    newPass: '',
    confirmPass: '',
    saving: false,
  },

  onInput(event) {
    const field = event.currentTarget.dataset.field
    this.setData({ [field]: event.detail.value })
  },

  async save() {
    if (this.data.saving) return
    if (!this.data.oldPass) {
      wx.showToast({ title: '先填当前口令', icon: 'none' })
      return
    }
    if (this.data.newPass.length < 6) {
      wx.showToast({ title: '新口令至少 6 位', icon: 'none' })
      return
    }
    if (this.data.newPass !== this.data.confirmPass) {
      wx.showToast({ title: '两次新口令不一致', icon: 'none' })
      return
    }

    this.setData({ saving: true })
    try {
      const ok = await api.setAdminPassphrase(this.data.oldPass, this.data.newPass)
      if (!ok) {
        wx.showToast({ title: '当前口令不对', icon: 'none' })
        return
      }
      this.setData({ oldPass: '', newPass: '', confirmPass: '' })
      wx.showToast({ title: '口令已更新', icon: 'none' })
    } catch (error) {
      wx.showToast({ title: error.message || '修改失败', icon: 'none' })
    } finally {
      this.setData({ saving: false })
    }
  },
})
