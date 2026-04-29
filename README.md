# SmogDetectionAPP

雾霾探测系统课程项目，使用 `HTML5 + CSS3 + JavaScript + Node.js + Express + SQLite` 实现。

## 项目功能

- 浏览器定位当前城市
- 服务端保存定位记录
- 服务端调用和风天气接口获取天气与 AQI
- 页面动态展示天气详情、空气质量和 24 小时温湿度折线图
- 导出服务器缓存数据，证明“先存服务器，再显客户端”的流程

## 技术栈

- 前端：HTML5、CSS3、原生 JavaScript、ECharts
- 后端：Node.js、Express
- 数据存储：SQLite（`node:sqlite`）
- 第三方服务：百度地图、和风天气

## 本地运行

1. 安装依赖：

```bash
npm install
```

2. 参考 `.env.example` 配置项目根目录下的 `.env`：

```env
PORT=3000
BAIDU_MAP_AK=your_baidu_map_ak
QWEATHER_API_KEY=your_qweather_api_key
QWEATHER_API_HOST=https://your-private-api-host.qweatherapi.com
DATA_DIR=C:\temp\smog-detection-app-data
```

3. 启动项目：

```bash
npm start
```

4. 打开浏览器访问：

```text
http://localhost:3000
```

## 手机端访问

项目最终采用内网穿透隧道方案进行手机端联调。

- 本地服务启动后，使用 `frp-oil.com` 开通隧道
- 将本地 `3000` 端口映射为可公网访问的地址
- 手机浏览器直接访问隧道地址
- 记得把最终使用的隧道域名加入百度地图 referer 白名单

## 调试接口

- `GET /api/config/public`：查看当前运行配置
- `GET /api/debug/storage`：查看定位和天气快照统计
- `GET /api/debug/export`：导出服务器缓存数据

## 测试

```bash
npm test
```

## 相关文档

- 项目需求与联调说明：[ProjectRequirement.md](./ProjectRequirement.md)
