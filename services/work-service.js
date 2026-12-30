const { baseUrl } = require('../config/server')

const statuses = {
  ready: '可下载',
  pending: '等待生成',
  processing: '生成中',
  failed: '生成失败'
}

function isVector(value) {
  return Array.isArray(value) && value.length === 3 && value.every(Number.isFinite)
}

function parseWorks(data) {
  if (!data || data.schemaVersion !== '1.0' || !Array.isArray(data.works)) {
    throw new Error('作品清单格式或版本不正确')
  }

  const ids = new Set()
  return data.works.map((item, index) => {
    const { id, name, status, version, createdAt, markerUrl, modelUrl, transform } = item || {}
    if (typeof id !== 'string' || !/^[A-Za-z0-9_-]+$/.test(id) || ids.has(id) ||
        typeof name !== 'string' || !name.trim() ||
        typeof status !== 'string' || !Object.prototype.hasOwnProperty.call(statuses, status) ||
        !Number.isSafeInteger(version) || version < 1 ||
        typeof createdAt !== 'string' || !Number.isFinite(Date.parse(createdAt))) {
      throw new Error(`清单第 ${index + 1} 项信息不完整或编号重复`)
    }
    ids.add(id)
    const work = { id, name: name.trim(), status, version, createdAt, statusText: statuses[status] }
    if (status !== 'ready') return work

    // 两份文件必须来自同一作品、同一版本，只接受约定的相对路径。
    const directory = `works/${id}/v${version}/`
    if (markerUrl !== directory + 'marker.jpg' || modelUrl !== directory + 'model.glb') {
      throw new Error(`作品 ${id} 的资源路径与编号或版本不一致`)
    }
    if (!transform || !Number.isFinite(transform.scale) || transform.scale <= 0 ||
        !isVector(transform.position) || !isVector(transform.rotation)) {
      throw new Error(`作品 ${id} 的模型参数不正确`)
    }
    return {
      ...work,
      markerUrl: baseUrl + markerUrl,
      modelUrl: baseUrl + modelUrl,
      transform: { scale: transform.scale, position: transform.position, rotation: transform.rotation }
    }
  })
}

function fetchWorks() {
  let task
  const promise = new Promise((resolve, reject) => {
    task = wx.request({
      url: baseUrl + 'works.json?t=' + Date.now(),
      timeout: 10000,
      success({ statusCode, data }) {
        if (statusCode !== 200) {
          reject(new Error(`清单请求失败（HTTP ${statusCode}）`))
          return
        }
        try {
          resolve(parseWorks(data))
        } catch (error) {
          reject(error)
        }
      },
      fail(error) {
        const timeout = /timeout/i.test(error.errMsg)
        reject(new Error(timeout ? '读取清单超时' : '无法连接资源服务器'))
      }
    })
  })
  return { promise, abort: () => task && task.abort() }
}

module.exports = { fetchWorks }
