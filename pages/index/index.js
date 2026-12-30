const { fetchWorks } = require('../../services/work-service')
const { downloadResources } = require('../../services/resource-service')

function emptySelection() {
  return {
    selectedId: '', selectedName: '', state: 'idle', error: '',
    marker: 0, model: 0, markerSize: '', modelSize: '', markerPath: ''
  }
}

function formatSize(bytes) {
  return bytes < 1048576
    ? (bytes / 1024).toFixed(1) + ' KiB'
    : (bytes / 1048576).toFixed(2) + ' MiB'
}

Page({
  data: {
    listState: 'initial',
    listError: '',
    works: [],
    ...emptySelection()
  },

  onShow() {
    this.opening = false
    if (this.data.listState === 'initial') this.refresh()
  },

  onHide() {
    if (!this.current) return
    this.cancelCurrent()
    if (this.data.listState === 'loading') {
      this.setData({ listState: 'initial' })
    } else {
      this.setData(emptySelection())
    }
  },

  onUnload() {
    this.cancelCurrent()
  },

  cancelCurrent() {
    // 先让旧回调失效，再中断网络任务。已开始的文件校验仍可能晚到。
    const previous = this.current
    this.current = null
    if (previous) previous.abort()
  },

  async refresh() {
    if (this.opening) return
    this.cancelCurrent()
    this.resources = null
    this.setData({ ...emptySelection(), works: [], listState: 'loading', listError: '' })
    const request = fetchWorks()
    this.current = request
    try {
      const works = await request.promise
      if (this.current !== request) return
      this.setData({ works, listState: works.length ? 'loaded' : 'empty' })
    } catch (error) {
      if (this.current !== request) return
      this.setData({ listState: 'failed', listError: error.message })
    } finally {
      if (this.current === request) this.current = null
    }
  },

  selectWork(event) {
    this.loadWork(event.currentTarget.dataset.id)
  },

  retry() {
    this.loadWork(this.data.selectedId)
  },

  async loadWork(id) {
    if (this.opening) return
    const work = this.data.works.find(item => item.id === id)
    if (!work || work.status !== 'ready') return
    if (this.data.selectedId === id && this.data.state !== 'failed') return

    this.cancelCurrent()
    this.resources = null
    this.setData({
      ...emptySelection(), selectedId: id, selectedName: work.name, state: 'loading'
    })
    const request = downloadResources(work, (key, progress) => {
      if (this.current === request) this.setData({ [key]: progress })
    })
    this.current = request
    try {
      const resources = await request.promise
      if (this.current !== request) return
      // 当前页只保留一对临时路径及对应的作品参数，供 AR 页面使用。
      this.resources = resources
      this.setData({
        state: 'ready',
        markerPath: resources.marker.path,
        markerSize: formatSize(resources.marker.size),
        modelSize: formatSize(resources.model.size)
      })
    } catch (error) {
      if (this.current !== request) return
      this.setData({ state: 'failed', error: error.message })
    } finally {
      if (this.current === request) this.current = null
    }
  },

  openCamera() {
    this.navigateToAR()
  },

  scanWork() {
    const resources = this.resources
    if (this.data.state !== 'ready' || !resources || resources.work.id !== this.data.selectedId) return
    this.navigateToAR(resources)
  },

  navigateToAR(resources) {
    if (this.opening) return
    this.opening = true
    // 只传递已校验的同一组临时文件和参数，不在路由中暴露文件路径。
    wx.navigateTo({
      url: resources ? '/pages/ar/index?source=work' : '/pages/ar/index',
      success({ eventChannel }) {
        if (!resources || !eventChannel) return
        const { work, marker, model } = resources
        eventChannel.emit('workReady', {
          id: work.id, version: work.version, name: work.name,
          transform: work.transform, markerPath: marker.path, modelPath: model.path
        })
      },
      fail: (error) => {
        this.opening = false
        console.error('AR 页面打开失败', error)
        wx.showToast({ title: '页面打开失败，请重试', icon: 'none' })
      }
    })
  }
})
