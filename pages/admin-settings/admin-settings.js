const app = getApp()
const api = require('../../utils/api')
const notify = require('../../utils/notify')

Page({
  data: {
    oldPass: '',
    newPass: '',
    confirmPass: '',
    saving: false,
    testing: false,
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

  async testNotify() {
    if (!notify.hasToken()) {
      wx.showModal({
        title: '还没配置 token',
        content: '请先在 utils/notify.js 里填入 PushPlus token 再测试',
        showCancel: false,
      })
      return
    }
    if (this.data.testing) return
    this.setData({ testing: true })
    wx.showLoading({ title: '发送中' })
    try {
      const result = await notify.sendTest()
      wx.hideLoading()
      if (result.ok) {
        wx.showModal({
          title: '已发送',
          content: '去微信里看看是否收到「麦家厨房 · 通知测试」',
          showCancel: false,
        })
      } else {
        wx.showModal({
          title: '发送失败',
          content: '请检查 token 是否正确、是否已实名，以及是否已把 www.pushplus.plus 加入 request 合法域名',
          showCancel: false,
        })
      }
    } catch (error) {
      wx.hideLoading()
      wx.showToast({ title: error.message || '测试失败', icon: 'none' })
    } finally {
      this.setData({ testing: false })
    }
  },
})
