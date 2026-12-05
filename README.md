# Loon-Plugins

收集与维护个人常用的 Loon 插件、脚本与去广告分流规则配置。

---

## 插件列表

### 1. 喜鸟提取收件人手机号 (`Xiniao_Receiver_Phone.plugin`)

拦截喜鸟运单收件人信息接口（`queryReceiverDesensitization`，兼容旧版 `receiverPhone`），自动提取收件人手机号并弹出系统通知，点击通知直接将手机号复制到剪贴板，不跳转任何多余页面。

#### 订阅链接
* **Loon 插件链接 (GitHub Raw)**：
  ```text
  https://raw.githubusercontent.com/tlsftlsftlsf/Loon-Plugins/main/Plugin/Xiniao_Receiver_Phone.plugin
  ```
* **国内加速链接 (jsDelivr)**：
  ```text
  https://fastly.jsdelivr.net/gh/tlsftlsftlsf/Loon-Plugins@main/Plugin/Xiniao_Receiver_Phone.plugin
  ```

---

### 2. 中通未派件地址关键词过滤 (`ZTO_Address_Filter.plugin`)

拦截掌中通派件列表接口（`NOT_DISPATCH_DETAIL_BUILD_LIST`），根据内置的地址关键词列表自动筛选过滤派件数据，只保留匹配的订单并弹出过滤统计通知。

#### 订阅链接
* **Loon 插件链接 (GitHub Raw)**：
  ```text
  https://raw.githubusercontent.com/tlsftlsftlsf/Loon-Plugins/main/Plugin/ZTO_Address_Filter.plugin
  ```
* **国内加速链接 (jsDelivr)**：
  ```text
  https://fastly.jsdelivr.net/gh/tlsftlsftlsf/Loon-Plugins@main/Plugin/ZTO_Address_Filter.plugin
  ```

---

### 3. 韵达超市 / 韵镖侠去广告 (`Yunda_Express_AdBlock.plugin`)

过滤**韵达超市**（`yun da chao shi`）、**韵镖侠** App 的开屏广告、弹窗推广及内嵌的穿山甲、快手、腾讯优量汇、贝梓移动等第三方广告联盟 SDK。

#### 订阅链接
* **Loon 插件链接 (GitHub Raw)**：
  ```text
  https://raw.githubusercontent.com/tlsftlsftlsf/Loon-Plugins/main/Plugin/Yunda_Express_AdBlock.plugin
  ```
* **国内加速链接 (jsDelivr)**：
  ```text
  https://fastly.jsdelivr.net/gh/tlsftlsftlsf/Loon-Plugins@main/Plugin/Yunda_Express_AdBlock.plugin
  ```

---

### 4. 儿童手表及联盟去广告 (`KidsWatch_AdBlock.plugin`)

过滤**小寻**（小寻电话手表 App）、**360儿童卫士** App 的开屏广告、自建广告位，以及内嵌的穿山甲、腾讯优量汇、快手联盟、百度百意、贝梓等多家广告联盟 SDK。

#### 订阅链接
* **Loon 插件链接 (GitHub Raw)**：
  ```text
  https://raw.githubusercontent.com/tlsftlsftlsf/Loon-Plugins/main/Plugin/KidsWatch_AdBlock.plugin
  ```
* **国内加速链接 (jsDelivr)**：
  ```text
  https://fastly.jsdelivr.net/gh/tlsftlsftlsf/Loon-Plugins@main/Plugin/KidsWatch_AdBlock.plugin
  ```

---

### 5. 快递100凭据捕获与未签收查询 (`Kuaidi100_Capture.plugin`)

本插件包含两个功能模块：
1. **自动抓取凭据**：自动捕获**快递100**（`kuaidihelp.com`）面单记录（`getWaybillRecord`）与物流查询（`getStatusByWaybillNo`）请求中的 `ts`、`sign`、`Cookie` 以及完整 `Headers`，自动持久化存储。
2. **定时查单推送**：每天定时（或在 Loon 中手动点击运行）拉取面单记录，自动跳过中通单号，并发查询妈妈驿站物流轨迹，智能双重判定是否签收，对未签收包裹按状态分组，推送详细通知及 Bark 预警。

#### 订阅链接
* **Loon 插件链接 (GitHub Raw)**：
  ```text
  https://raw.githubusercontent.com/tlsftlsftlsf/Loon-Plugins/main/Plugin/Kuaidi100_Capture.plugin
  ```
* **国内加速链接 (jsDelivr)**：
  ```text
  https://fastly.jsdelivr.net/gh/tlsftlsftlsf/Loon-Plugins@main/Plugin/Kuaidi100_Capture.plugin
  ```

---

### 6. 圆通派件批量交接上传 (`YTO_Handon_Upload.plugin`)

自动捕获**圆通行者** App 的派件列表（`queryDeliverySignList`）与交接上传（`handonUpload`）完整请求头与请求体；凭据就绪后自动以 `pageSize=200` 拉取第 1 页全部运单，仅替换 `waybillNo` 与当前运行时间 `createTime`（其他请求头与 body 字段严格保持捕获值不变），并发执行批量交接上传并通过 Loon 本地通知与 Bark（分组：`快递相关`）推送明细。同时内置默认关闭定时的脚本入口，方便在 Loon 中手动重跑。

> **注意**：`queryDeliverySignList`（`:10443`）与 `handonUpload`（`:48091`）均使用非标准 HTTPS 端口，请在 Loon 全局 **MitM 设置中开启非 443 端口解析**。

#### 订阅链接
* **Loon 插件链接 (GitHub Raw)**：
  ```text
  https://raw.githubusercontent.com/tlsftlsftlsf/Loon-Plugins/main/Plugin/YTO_Handon_Upload.plugin
  ```
* **国内加速链接 (jsDelivr)**：
  ```text
  https://fastly.jsdelivr.net/gh/tlsftlsftlsf/Loon-Plugins@main/Plugin/YTO_Handon_Upload.plugin
  ```

---

## 规则分流 (Rule-Set) 列表

如果你希望通过 Loon、Surge 或 Shadowrocket 的规则集形式引用：

* **韵达超市去广告规则集**：
  ```text
  https://raw.githubusercontent.com/tlsftlsftlsf/Loon-Plugins/main/Rule/Yunda_Express_AdBlock.list
  ```
* **儿童手表去广告规则集**：
  ```text
  https://raw.githubusercontent.com/tlsftlsftlsf/Loon-Plugins/main/Rule/KidsWatch_AdBlock.list
  ```

---

## 安装与使用方式

1. 打开 **Loon** -> 点击底部 **「配置」** -> 选择 **「插件」**；
2. 点击右上角 **「+」** 号；
3. 将上述对应插件的订阅链接粘贴至 **「URL」** 输入框，点击保存并启用；
4. 首次使用脚本类插件请确保 Loon 的 **MITM (中间人证书)** 已安装并信任。
