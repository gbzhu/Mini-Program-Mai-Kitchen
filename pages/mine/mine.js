const app = getApp()
const api = require('../../utils/api')

Page({
  data: {
    loading: true,
    signedIn: false,
    userId: '',
    userName: '',
    avatarUrl: '',
    isAdmin: false,
  },

  async onShow() {
    this.setData({ loading: true })
    let profile = {}
    try {
      profile = wx.getStorageSync('userProfile') || {}
    } catch (error) {
      profile = {}
    }
    try {
      const session = await api.getSession()
      if (!session) {
        this.setData({ loading: false, signedIn: false, userId: '', userName: '', avatarUrl: '', isAdmin: false })
        app.globalData.session = null
        app.globalData.isAdmin = false
        return
      }
      const isAdmin = await api.isAdmin()
      app.globalData.session = session
      app.globalData.isAdmin = isAdmin
      const uid = String(session.user.id || '')
      this.setData({
        loading: false,
        signedIn: true,
        userId: uid.length > 10 ? `${uid.slice(0, 6)}…${uid.slice(-4)}` : uid,
        userName: profile.nickName || '',
        avatarUrl: profile.avatarUrl || '',
        isAdmin,
      })
    } catch (error) {
      this.setData({ loading: false, signedIn: false })
    }
  },

  goLogin() {
    wx.navigateTo({ url: '/pages/login/login' })
  },

  goAdmin() {
    wx.navigateTo({ url: '/pages/admin-home/admin-home' })
  },

  goDishes() {
    wx.navigateTo({ url: '/pages/admin-dishes/admin-dishes' })
  },

  goSettings() {
    wx.navigateTo({ url: '/pages/admin-settings/admin-settings' })
  },

  claimAdmin() {
    wx.showModal({
      title: '管理员入口',
      editable: true,
      placeholderText: '请输入管理口令',
      success: async (res) => {
        if (!res.confirm || !res.content) return
        try {
          const ok = await api.claimAdmin(res.content)
          if (!ok) {
            wx.showToast({ title: '口令不对', icon: 'none' })
            return
          }
          app.globalData.isAdmin = true
          this.setData({ isAdmin: true })
          wx.showToast({ title: '已经是管理员了', icon: 'none' })
        } catch (error) {
          wx.showToast({ title: error.message || '校验失败', icon: 'none' })
        }
      },
    })
  },

  async logout() {
    try {
      await api.signOut()
    } catch (error) {
      // 忽略登出失败，本地状态照样清理
    }
    app.globalData.session = null
    app.globalData.isAdmin = false
    this.setData({ signedIn: false, isAdmin: false, userId: '', userName: '', avatarUrl: '' })
  },
})
