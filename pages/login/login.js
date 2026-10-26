const app = getApp()
const api = require('../../utils/api')

Page({
  data: {
    loading: false,
    error: '',
    nickName: '',
    avatarUrl: '',
  },

  onLoad() {
    try {
      const profile = wx.getStorageSync('userProfile')
      if (profile && profile.nickName) {
        this.setData({ nickName: profile.nickName, avatarUrl: profile.avatarUrl || '' })
      }
    } catch (error) {
      // 忽略
    }
  },

  onChooseAvatar(event) {
    this.setData({ avatarUrl: event.detail.avatarUrl || '' })
  },

  onNickName(event) {
    this.setData({ nickName: event.detail.value })
  },

  async onLogin() {
    if (this.data.loading) return
    const nickName = this.data.nickName.trim()
    if (!nickName) {
      wx.showToast({ title: '点上方输入框，选你的微信昵称', icon: 'none' })
      return
    }
    this.setData({ loading: true, error: '' })
    try {
      const session = await api.signInWithWechat()
      wx.setStorageSync('userProfile', {
        nickName,
        avatarUrl: this.data.avatarUrl || '',
      })
      app.globalData.session = session
      app.globalData.isAdmin = await api.isAdmin()
      wx.showToast({ title: '登录成功', icon: 'none' })
      const pages = getCurrentPages()
      if (pages.length > 1) {
        wx.navigateBack()
      } else {
        wx.switchTab({ url: '/pages/mine/mine' })
      }
    } catch (error) {
      this.setData({ error: error.message || '登录失败' })
    } finally {
      this.setData({ loading: false })
    }
  },
})
