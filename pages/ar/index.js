const CAMERA = 'scope.camera'
const START_TIMEOUT = 15000
const LOCAL_FOX = {
  name: '赤狐',
  assetId: 'local-fox',
  markerPath: '/assets/markers/test-marker.jpg',
  modelPath: '/assets/models/test-model.glb',
  position: '0 0.00064 0.05582',
  rotation: '0 30 0',
  scale: '0.0052 0.0052 0.0052'
}

function scanMessages(name) {
  return {
    preparing: `正在准备识别图和${name}模型…`,
    scanning: `请将完整的${name}图片放入框内`,
    rendering: `已识别，正在显示${name}…`,
    tracked: `已识别${name} · 移动手机观察`,
    lost: `已失去目标，请重新对准${name}图片`
  }
}

// 清单服务已校验向量。只在进入 AR 时转换为 XR-Frame 所需的三元字符串。
function workTarget({ id, version, name, markerPath, modelPath, transform }) {
  const { scale, position, rotation } = transform
  return {
    name, markerPath, modelPath,
    assetId: `work-${id}-v${version}`,
    position: position.join(' '),
    rotation: rotation.join(' '),
    scale: [scale, scale, scale].join(' ')
  }
}

function checkFile(path) {
  return new Promise((resolve, reject) => {
    wx.getFileSystemManager().access({ path, success: resolve, fail: reject })
  })
}

function systemCameraDenied() {
  return !!wx.getAppAuthorizeSetting && wx.getAppAuthorizeSetting().cameraAuthorized === 'denied'
}

function canvasSize(size) {
  const info = wx.getWindowInfo()
  const { windowWidth: width, windowHeight: height } = size || info
  return {
    width,
    height,
    renderWidth: Math.round(width * info.pixelRatio),
    renderHeight: Math.round(height * info.pixelRatio)
  }
}

Page({
  data: {
    phase: 'checking',
    message: '正在检查相机权限…',
    action: '',
    mounted: false,
    scanStatus: 'preparing',
    scanMessage: '',
    sceneConfig: null
  },

  onLoad(options = {}) {
    this.session = 0
    this.dynamic = options.source === 'work'
    if (!this.dynamic) {
      this.target = LOCAL_FOX
      return
    }

    // 资源可能在 onShow 前或后送达。动态入口不使用本地赤狐兜底。
    this.channel = this.getOpenerEventChannel()
    this.receiveWork = payload => {
      if (this.expired || this.target) return
      if (!payload || !payload.id || !payload.name || !payload.markerPath || !payload.modelPath ||
          !payload.transform || !Array.isArray(payload.transform.position) ||
          !Array.isArray(payload.transform.rotation) || !Number.isFinite(payload.transform.scale)) {
        return this.resourceIssue()
      }
      this.target = workTarget(payload)
      if (this.visible) this.startCamera()
    }
    if (this.channel && this.channel.once) this.channel.once('workReady', this.receiveWork)
  },

  onShow() {
    this.visible = true
    if (this.expired) return this.resourceIssue()
    if (this.target) return this.startCamera()
    this.setData({ phase: 'waiting', message: '正在接收作品资源…', action: '' })
    this.timer = setTimeout(() => this.resourceIssue(), 5000)
  },

  onHide() {
    this.visible = false
    this.stopCamera()
  },

  onUnload() {
    this.visible = false
    ++this.session
    clearTimeout(this.timer)
    if (this.channel && this.channel.off) this.channel.off('workReady', this.receiveWork)
  },

  resourceIssue() {
    this.expired = true
    this.showIssue('resource', '作品资源不可用，请返回作品库刷新清单并重新下载。', '返回作品库')
  },

  stopCamera() {
    // 使旧授权回调失效。移除组件后才允许下一次创建 XR 场景。
    ++this.session
    clearTimeout(this.timer)
    this.setData({ mounted: false, phase: 'hidden', message: '', action: '' })
  },

  showIssue(phase, message, action = '重试') {
    clearTimeout(this.timer)
    this.setData({ mounted: false, phase, message, action })
  },

  showPermissionIssue() {
    if (systemCameraDenied()) {
      this.showIssue('system', '请在手机系统设置中允许微信使用摄像头。', '打开系统设置')
    } else {
      this.showIssue('permission', '请在小程序设置中允许使用摄像头，才能预览画面。', '打开小程序设置')
    }
  },

  async startCamera() {
    const session = ++this.session
    clearTimeout(this.timer)
    const target = this.target
    this.messages = scanMessages(target.name)
    if (this.dynamic) {
      this.setData({ phase: 'checking', message: '正在检查作品文件…', action: '' })
      try {
        await Promise.all([checkFile(target.markerPath), checkFile(target.modelPath)])
      } catch (error) {
        if (session === this.session) this.resourceIssue()
        return
      }
      if (session !== this.session) return
    }
    this.setData({ phase: 'checking', message: '正在检查相机权限…', action: '' })
    try {
      if (systemCameraDenied()) return this.showPermissionIssue()
      const { authSetting } = await wx.getSetting({})
      if (session !== this.session) return
      if (authSetting[CAMERA] === false) return this.showPermissionIssue()

      // 使用微信的隐私授权弹窗，首次同意后才请求摄像头。
      if (wx.requirePrivacyAuthorize) {
        // 该接口只支持回调，必须等用户选择后才能继续。
        await new Promise((success, fail) => wx.requirePrivacyAuthorize({ success, fail }))
      }
      if (session !== this.session) return
      if (!authSetting[CAMERA]) await wx.authorize({ scope: CAMERA })
      if (session !== this.session) return

      const size = canvasSize()
      this.watchStartup('相机启动超时，请在手机微信中重试，并检查摄像头是否被占用。')
      this.setData({
        phase: 'starting',
        scanStatus: 'preparing',
        scanMessage: this.messages.preparing,
        sceneConfig: { ...target, session },
        message: '正在启动后置相机…',
        ...size,
        mounted: true
      })
    } catch (error) {
      if (session !== this.session) return
      console.warn('相机授权检查失败', error)
      if (error.errno === 112 || /privacy api banned|scope is not declared/.test(error.errMsg || '')) {
        this.showIssue('error', '小程序尚未配置摄像头的隐私声明，请联系开发者。')
      } else if (error.errno === 104 || /privacy/i.test(error.errMsg || '')) {
        this.showIssue('error', '需要同意小程序隐私保护指引才能继续，请稍后重试。')
      } else if (error.errno === 103 || /auth deny|auth denied/i.test(error.errMsg || '')) {
        this.showPermissionIssue()
      } else {
        this.showIssue('error', '无法获取相机权限，请检查微信版本和设备权限后重试。')
      }
    }
  },

  handleAction() {
    const { phase } = this.data
    if (phase === 'resource') {
      wx.navigateBack({ fail: () => wx.reLaunch({ url: '/pages/index/index' }) })
      return
    }
    if (phase === 'error') return this.startCamera()
    if (phase !== 'system' && phase !== 'permission') return

    const session = this.session
    const options = {
      success: () => {
        // 进入系统设置时也可能发生 onHide/onShow，避免重复启动。
        if (session === this.session) this.startCamera()
      },
      fail: () => {
        if (session === this.session) {
          wx.showToast({ title: '请手动打开设置', icon: 'none' })
        }
      }
    }
    if (phase === 'system') wx.openAppAuthorizeSetting(options)
    else wx.openSetting(options)
  },

  watchStartup(message) {
    clearTimeout(this.timer)
    const session = this.session
    this.timer = setTimeout(() => {
      if (session === this.session && this.data.mounted) this.showIssue('error', message)
    }, START_TIMEOUT)
  },

  onCameraReady({ detail }) {
    if (detail.session !== this.session || this.data.phase !== 'starting') return
    this.watchStartup('识别图或模型初始化超时，请重新加载。')
    this.setData({ phase: 'live' })
  },

  onScanChange({ detail }) {
    const status = detail.status
    if (detail.session !== this.session || this.data.phase !== 'live' || !this.messages[status]) return
    // 等待用户对准图片没有时间限制，只有资源初始化需要超时保护。
    clearTimeout(this.timer)
    if (status === 'rendering') this.watchStartup(`${this.target.name}模型显示超时，请重新加载。`)
    this.setData({ scanStatus: status, scanMessage: this.messages[status] })
  },

  onCameraError({ detail }) {
    if (detail.session !== this.session || !this.data.mounted) return
    if (detail.source === 'marker') {
      return this.showIssue('error', `${this.target.name}识别图加载失败，请重试。`)
    }
    if (detail.source === 'model') {
      return this.showIssue('error', `${this.target.name}三维模型加载失败，请重试。`)
    }
    if (systemCameraDenied()) return this.showPermissionIssue()
    this.showIssue('error', 'AR 相机启动失败。请在手机微信中重试，或检查设备是否支持 AR。')
  },

  onResize({ size }) {
    if (this.data.mounted) this.setData(canvasSize(size))
  }
})
