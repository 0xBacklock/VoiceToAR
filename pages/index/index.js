Page({
  onShow() {
    this.opening = false
  },

  openCamera() {
    if (this.opening) return
    this.opening = true
    wx.navigateTo({
      url: '/pages/ar/index',
      fail: (error) => {
        this.opening = false
        console.error('AR 页面打开失败', error)
        wx.showToast({ title: '页面打开失败，请重试', icon: 'none' })
      }
    })
  }
})
