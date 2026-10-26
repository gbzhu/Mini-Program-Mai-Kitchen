// 云服务客户端：整个小程序只初始化这一次，数据库 / 登录 / 存储共用同一实例。
// SDK 已本地内嵌到 utils/vendor（发布环境装不了 npm 包，不再依赖在线安装）。
// 真机小程序环境没有全局 URL / URLSearchParams，必须先补 polyfill 再初始化 SDK。
const { ensureUrlPolyfill } = require('./url-polyfill')
ensureUrlPolyfill()

const { createMiniProgramWorkBuddyCloud } = require('./vendor/miniprogram')
const { createDiagnosticWx } = require('./workbuddy-cloud-diagnostics')

// publicConfig 由云服务开通结果下发，endpoint 与 publishableKey 必须原样透传。
const publicConfig = {
  endpoint: 'https://mp-api.app.workbuddy.host',
  publishableKey: 'wbpk_EkRW53CADvWLdywUgnZg5y_CieCUCwhi4qBKxV8ZDgGV5Qw5cG5uJvc',
}

const cloud = createMiniProgramWorkBuddyCloud({
  endpoint: publicConfig.endpoint,
  publishableKey: publicConfig.publishableKey,
  wx: createDiagnosticWx(wx),
})

module.exports = { cloud, publicConfig }
