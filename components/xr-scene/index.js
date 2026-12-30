// 微信 EARTrackerState 的取值，和 ar-tracker-switch 的布尔值分开处理。
const TRACKER = { DETECTING: 1, DETECTED: 2, ERROR: 3 }

Component({
  // 每次挂载只接收一组参数。切换作品时由宿主页面重建整个组件。
  properties: {
    sceneConfig: Object
  },

  data: { tracked: false },

  lifetimes: {
    detached() {
      this.closed = true
      this.xrScene = null
    }
  },

  methods: {
    onSceneReady({ detail }) {
      if (this.closed) return
      this.xrScene = detail.value
      if (this.arReady) this.readTracker()
    },

    onARReady() {
      if (this.closed) return
      this.arReady = true
      this.triggerEvent('cameraready', { session: this.data.sceneConfig.session })
      this.readTracker()
      this.updateStatus()
    },

    readTracker() {
      // 初始状态可能在事件绑定前就已改变，补读一次当前值。
      if (!this.xrScene) return
      const element = this.xrScene.getElementById('work-marker')
      if (!element) return
      const tracker = element.getComponent(wx.getXrFrameSystem().ARTracker)
      if (tracker) this.applyTrackerState(tracker)
    },

    onTrackerState({ detail }) {
      this.applyTrackerState(detail.value)
    },

    applyTrackerState(tracker) {
      if (tracker.state === TRACKER.ERROR) {
        this.failScene('marker', tracker.errorMessage)
      } else if (tracker.state === TRACKER.DETECTING || tracker.state === TRACKER.DETECTED) {
        this.setTracking(tracker.state === TRACKER.DETECTED)
      }
    },

    onTrackerSwitch({ detail }) {
      this.setTracking(detail.value === true)
    },

    setTracking(active) {
      if (this.closed) return
      this.trackerReady = true
      if (active) this.seen = true
      // 只切换可见性，姿态逐帧更新交由 XR-Frame，不重复创建模型。
      if (active !== this.data.tracked) this.setData({ tracked: active })
      this.updateStatus()
    },

    onAssetsLoaded({ detail }) {
      const errors = detail.value && detail.value.errors
      if (errors && Object.keys(errors).length) {
        this.failScene('model', errors)
        return
      }
      this.assetReady = true
      this.updateStatus()
    },

    onModelReady() {
      this.modelReady = true
      this.updateStatus()
    },

    updateStatus() {
      if (this.closed || !this.arReady || !this.trackerReady || !this.assetReady) return
      let status = this.seen ? 'lost' : 'scanning'
      if (this.data.tracked) status = this.modelReady ? 'tracked' : 'rendering'
      if (status === this.lastStatus) return
      this.lastStatus = status
      this.triggerEvent('scanchange', { status, session: this.data.sceneConfig.session })
    },

    onARError({ detail }) {
      this.failScene('camera', detail)
    },

    failScene(source, error) {
      if (this.closed) return
      this.closed = true
      const { assetId, session } = this.data.sceneConfig
      console.error('AR 场景异常', assetId, source, error)
      this.triggerEvent('cameraerror', { source, session })
    }
  }
})
