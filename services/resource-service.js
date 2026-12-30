// 只读临时文件，避免将整个模型加载到 JS 内存。
function fileSize(path, label) {
  return new Promise((resolve, reject) => {
    wx.getFileSystemManager().stat({
      path,
      success: ({ stats }) => resolve(stats.size),
      fail: () => reject(new Error(`无法读取${label}大小`))
    })
  })
}

function readHeader(filePath, length, label) {
  return new Promise((resolve, reject) => {
    wx.getFileSystemManager().readFile({
      filePath, position: 0, length,
      success: ({ data }) => resolve(data),
      fail: () => reject(new Error(`无法读取${label}文件头`))
    })
  })
}

async function checkMarker(path, size) {
  const bytes = new Uint8Array(await readHeader(path, 3, '识别图'))
  if (size < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) {
    throw new Error('识别图不是有效的 JPEG 文件')
  }
  const info = await new Promise((resolve, reject) => {
    wx.getImageInfo({
      src: path,
      success: resolve,
      fail: () => reject(new Error('识别图无法解码'))
    })
  })
  if (!(info.width > 0 && info.height > 0)) throw new Error('识别图尺寸无效')
  return { path, size, width: info.width, height: info.height }
}

async function checkModel(path, size) {
  const data = await readHeader(path, 20, '模型')
  if (data.byteLength !== 20) throw new Error('模型文件头不完整')
  // GLB 2.0 小端序：glTF、版本、文件总长，随后是首个 JSON 数据块的长度和类型。
  const header = new DataView(data)
  const jsonLength = header.getUint32(12, true)
  if (header.getUint32(0, true) !== 0x46546c67 || header.getUint32(4, true) !== 2 ||
      header.getUint32(8, true) !== size || header.getUint32(16, true) !== 0x4e4f534a ||
      !jsonLength || jsonLength % 4 !== 0 || jsonLength + 20 > size || size % 4 !== 0) {
    throw new Error('GLB 模型格式不正确或文件不完整')
  }
  return { path, size }
}

function downloadResources(work, onProgress) {
  const tasks = []
  let stopped = false

  function abort() {
    if (stopped) return
    stopped = true
    tasks.forEach(task => task.abort())
  }

  function download(key, label, url, check) {
    let last = 0
    function report(value) {
      if (stopped || value <= last) return
      last = value
      onProgress(key, value)
    }

    const transfer = new Promise((resolve, reject) => {
      const task = wx.downloadFile({
        url,
        timeout: 30000,
        success({ statusCode, tempFilePath }) {
          if (statusCode !== 200 || !tempFilePath) {
            reject(new Error(`${label}下载失败（HTTP ${statusCode}）`))
            return
          }
          resolve(tempFilePath)
        },
        fail(error) {
          const reason = /timeout/i.test(error.errMsg) ? '下载超时' : '下载失败，请检查网络'
          reject(new Error(label + reason))
        }
      })
      tasks.push(task)
      // 保留最后一个百分点，直到该文件通过校验。
      task.onProgressUpdate(({ progress }) => {
        if (Number.isFinite(progress)) report(Math.min(99, Math.floor(progress)))
      })
    })
    return transfer.then(async path => {
      if (stopped) return
      const size = await fileSize(path, label)
      if (stopped) return
      const file = await check(path, size)
      report(100)
      return file
    })
  }

  const promise = Promise.all([
    download('marker', '识别图', work.markerUrl, checkMarker),
    download('model', '模型', work.modelUrl, checkModel)
  ]).then(([marker, model]) => {
    if (stopped) throw new Error('已取消下载')
    return { work, marker, model }
  }).catch(error => {
    abort()
    throw error
  })
  return { promise, abort }
}

module.exports = { downloadResources }
