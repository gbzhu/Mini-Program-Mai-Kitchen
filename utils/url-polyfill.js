// 真机小程序的 JSCore 没有全局 URL / URLSearchParams，而云服务 SDK 依赖它们拼请求地址。
// 这里补一个按 SDK 实际用法裁剪过的实现：
// - URL：解析绝对 http(s) 地址（protocol/host/pathname/search/hash/origin/href/toString）
// - URLSearchParams：append / set / get / toString，且对 searchParams 的修改会同步回 URL
// 只在环境缺失时安装，浏览器或新版基础库自带时不覆盖。

function encodeFormComponent(value) {
  return encodeURIComponent(String(value)).replace(/[!'()*~]/g, function (c) {
    return '%' + c.charCodeAt(0).toString(16).toUpperCase()
  })
}

function decodeFormComponent(value) {
  return decodeURIComponent(String(value).replace(/\+/g, ' '))
}

class MiniURLSearchParams {
  constructor(init, onChange) {
    this._pairs = []
    this._onChange = typeof onChange === 'function' ? onChange : null
    if (typeof init === 'string' && init) {
      init
        .replace(/^[?#]/, '')
        .split('&')
        .forEach((part) => {
          if (!part) return
          const eq = part.indexOf('=')
          if (eq === -1) {
            this._pairs.push([decodeFormComponent(part), ''])
          } else {
            this._pairs.push([
              decodeFormComponent(part.slice(0, eq)),
              decodeFormComponent(part.slice(eq + 1)),
            ])
          }
        })
    }
  }

  _notify() {
    if (this._onChange) this._onChange(this.toString())
  }

  append(name, value) {
    this._pairs.push([String(name), String(value)])
    this._notify()
  }

  set(name, value) {
    const key = String(name)
    let replaced = false
    this._pairs = this._pairs.filter((pair) => {
      if (pair[0] !== key) return true
      if (replaced) return false
      replaced = true
      pair[1] = String(value)
      return true
    })
    if (!replaced) this._pairs.push([key, String(value)])
    this._notify()
  }

  get(name) {
    const key = String(name)
    for (let i = 0; i < this._pairs.length; i += 1) {
      if (this._pairs[i][0] === key) return this._pairs[i][1]
    }
    return null
  }

  has(name) {
    return this.get(name) !== null
  }

  toString() {
    return this._pairs
      .map((pair) => `${encodeFormComponent(pair[0])}=${encodeFormComponent(pair[1])}`)
      .join('&')
  }
}

class MiniURL {
  constructor(input) {
    if (typeof input !== 'string') throw new TypeError('Invalid URL: not a string')
    const match = /^(https?):\/\/([^/?#]+)([^?#]*)(\?[^#]*)?(#.*)?$/i.exec(input.trim())
    if (!match) throw new TypeError(`Invalid URL: ${input}`)
    this.protocol = `${match[1].toLowerCase()}:`
    this.host = match[2]
    this.hostname = match[2].split(':')[0]
    this.port = match[2].indexOf(':') >= 0 ? match[2].split(':')[1] : ''
    this.pathname = match[3] || '/'
    this.hash = match[5] || ''
    this.origin = `${this.protocol}//${this.host}`
    const self = this
    this.searchParams = new MiniURLSearchParams(match[4] ? match[4].slice(1) : '', (query) => {
      self.search = query ? `?${query}` : ''
    })
    this.search = match[4] || ''
  }

  get href() {
    return `${this.origin}${this.pathname}${this.search}${this.hash}`
  }

  toString() {
    return this.href
  }
}

function ensureUrlPolyfill() {
  const g = typeof globalThis !== 'undefined' ? globalThis : {}

  // 检测系统 URL 是否能正确解析 https://host（无路径），微信开发工具新版本有残缺实现
  let needUrlPolyfill = typeof g.URL === 'undefined'
  if (!needUrlPolyfill) {
    try {
      const test = new g.URL('https://mp-api.app.workbuddy.host')
      if (!test.hostname || test.hostname !== 'mp-api.app.workbuddy.host') {
        needUrlPolyfill = true
      }
    } catch (e) {
      needUrlPolyfill = true
    }
  }

  if (needUrlPolyfill) g.URL = MiniURL
  if (typeof g.URLSearchParams === 'undefined') g.URLSearchParams = MiniURLSearchParams
}

module.exports = { ensureUrlPolyfill, MiniURL, MiniURLSearchParams }
