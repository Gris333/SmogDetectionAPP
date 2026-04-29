# 雾霾探测系统项目需求说明

## 1. 项目背景

雾霾的频繁出现会影响人们出行与健康，因此需要设计一款面向手机端的雾霾探测系统，用于展示当前定位城市的天气信息、空气质量指数和温湿度趋势。本项目依据《雾霾探测系统设计》B 级达标测试题进行工程化实现，重点满足课程验收中的功能正确性、界面美观性与文档完整性要求。

## 2. 原题要求整理

### 2.1 任务目标

- 实现手机端雾霾探测系统。
- 支持定位城市并将城市信息保存在服务器端。
- 支持动态展示天气详情和空气质量指数。
- 支持展示温度与湿度折线图。
- 完成实验报告。

### 2.2 功能要求

1. 定位功能：客户端获取定位城市后，必须先提交至服务器端保存，再同步显示到客户端。
2. 界面设计：页面包含天气与空气质量指数动态显示。
3. 天气详情与 AQI：服务器读取定位城市后，调用第三方天气接口获取天气详情和空气质量指数，并将结果保存到服务器端，再返回给客户端展示。
4. 完成实验报告：报告至少包含问题描述、方案设计、数据获取、结果展示及分析、心得与体会。

### 2.3 实验说明

- 可通过百度地图 API 获取定位数据。
- 天气和空气质量数据可通过和风天气、墨迹天气、百度天气等平台获取。
- 页面可使用 HTML5 技术开发，核心目的是解决不同手机像素密度下的适配问题。
- 页面主要结构分为 Header 与 Body：
  - Header：定位信息与状态区。
  - Body：天气/AQI 动态展示区、温湿度折线图区。

### 2.4 评分标准拆解

#### 实验部分（80 分）

- 定位功能是否正确、合理：20 分
- 界面设计是否美观、易操作：20 分
- 天气与空气质量指数设计是否正确、全面、可行：20 分
- 编码测试功能是否能够实现：20 分

#### 报告部分（20 分）

- 方案设计与论证：10 分
- 结果与分析：5 分
- 报告完整性与规范性：5 分

## 3. 项目验收目标

- 能在 H5 页面中完成定位，并将城市信息保存到本地服务器数据库。
- 能基于服务器中已存储的定位城市查询天气、AQI 和未来 24 小时温湿度数据。
- 客户端页面不直接访问天气 API，所有天气与空气质量数据均经过服务端中转与存储。
- 页面在常见手机尺寸下布局清晰、按钮易点击、状态可感知。
- 能输出可直接用于实验报告撰写的结构化素材。

## 4. 技术栈与选型结论

### 4.1 前端

- HTML5
- CSS3
- 原生 JavaScript
- ECharts（温湿度折线图）

#### 选型理由

- 原生 H5 适合课程项目快速实现，页面结构直接、依赖少。
- HTML5 + CSS3 便于处理移动端适配。
- ECharts 对折线图场景支持成熟，能快速完成课程所需可视化要求。

### 4.2 后端

- Node.js 22
- Express
- SQLite（通过 `node:sqlite`）

#### 选型理由

- Node.js 与前端 JavaScript 技术栈统一，开发效率高。
- Express 足够轻量，适合快速搭建课程项目接口。
- SQLite 具备真正持久化能力，不依赖单独数据库服务，适合本地演示与验收。

## 5. 系统架构

### 5.1 架构流程

`H5 页面 -> /api/location -> SQLite -> /api/weather -> 和风天气 API -> SQLite -> H5 页面`

### 5.2 数据流向说明

1. 前端页面调用百度地图 JavaScript API 获取定位结果。
2. 前端将 `city / province / district / latitude / longitude / source` 提交给服务端 `POST /api/location`。
3. 服务端将定位记录写入 `locations` 表并返回标准化定位数据。
4. 前端请求 `GET /api/weather`。
5. 服务端读取最近一次定位信息，调用和风天气接口拉取天气实况、24 小时天气和空气质量数据。
6. 服务端将查询结果写入 `weather_snapshots` 表。
7. 服务端将页面展示所需 JSON 返回给前端，前端刷新天气卡片、AQI 卡片与折线图。

## 6. 页面结构设计

### 6.1 Header 区

- 系统标题
- 当前城市
- 定位状态
- 最近更新时间
- 刷新按钮

### 6.2 Body 区

- 当前天气卡片
- 空气质量 AQI 卡片
- 污染物摘要卡片
- 温湿度 24 小时折线图
- 异常提示区

## 7. 移动端适配方案

- 使用 `meta viewport` 控制布局视口。
- 使用 `rem + clamp() + vw` 组合实现弹性字体与间距。
- 使用 CSS Grid 与 Flex 做卡片式布局。
- 兼容 `env(safe-area-inset-*)`，适配刘海屏。
- 避免写死大像素值，所有主要尺寸使用相对单位。
- 图表容器高度使用响应式高度，在手机与桌面模拟器下保持可读性。

## 8. 接口设计

### 8.1 `POST /api/location`

#### 请求体

```json
{
  "city": "西安市",
  "province": "陕西省",
  "district": "雁塔区",
  "latitude": 34.23053,
  "longitude": 108.93425,
  "source": "baidu-map"
}
```

#### 功能说明

- 接收客户端定位结果。
- 将定位记录写入数据库。
- 返回标准化定位信息。

#### 响应示例

```json
{
  "success": true,
  "data": {
    "id": 1,
    "city": "西安市",
    "province": "陕西省",
    "district": "雁塔区",
    "latitude": 34.23053,
    "longitude": 108.93425,
    "source": "baidu-map",
    "createdAt": "2026-04-22T10:00:00.000Z"
  }
}
```

### 8.2 `GET /api/location`

#### 功能说明

- 获取最近一次保存的定位结果。
- 页面刷新后可用该接口恢复城市展示。

### 8.3 `GET /api/weather`

#### 功能说明

- 读取最近一次定位记录。
- 调用和风天气实时天气、24 小时天气和空气质量接口。
- 将天气快照写入数据库。
- 返回前端可直接展示的聚合结果。

#### 响应结构

```json
{
  "success": true,
  "data": {
    "location": {},
    "weather": {},
    "airQuality": {},
    "chart": {
      "times": [],
      "temperatures": [],
      "humidities": []
    },
    "updatedAt": "2026-04-22T10:05:00.000Z"
  }
}
```

## 9. 数据库设计

### 9.1 `locations`

| 字段名 | 类型 | 说明 |
| --- | --- | --- |
| id | INTEGER | 主键，自增 |
| city | TEXT | 城市名 |
| province | TEXT | 省份 |
| district | TEXT | 区县 |
| latitude | REAL | 纬度 |
| longitude | REAL | 经度 |
| source | TEXT | 定位来源 |
| created_at | TEXT | 创建时间 |

### 9.2 `weather_snapshots`

| 字段名 | 类型 | 说明 |
| --- | --- | --- |
| id | INTEGER | 主键，自增 |
| location_id | INTEGER | 对应定位记录 |
| weather_json | TEXT | 实时天气 JSON |
| air_quality_json | TEXT | 空气质量 JSON |
| hourly_json | TEXT | 24 小时天气 JSON |
| created_at | TEXT | 抓取时间 |

## 10. 第三方 API 方案

### 10.1 百度地图 API

用途：

- 浏览器端定位
- 反解析城市信息

建议使用：

- 百度地图 JavaScript API
- 浏览器优先通过 HTTPS 访问页面，提高定位成功率

### 10.2 和风天气 API

用途：

- `/v7/weather/now`：实时天气
- `/v7/weather/24h`：未来 24 小时天气
- `/airquality/v1/current/{latitude}/{longitude}`：实时空气质量

说明：

- 天气相关请求全部由服务端发出。
- 不使用已弃用的旧版空气质量接口。

## 11. API Key 申请指南

### 11.1 百度地图 AK 申请步骤

1. 打开百度地图开放平台。
2. 注册或登录开发者账号。
3. 创建应用，选择浏览器端或 JavaScript API 场景。
4. 获取浏览器端 AK。
5. 配置安全设置，建议绑定域名或来源白名单。
6. 在项目环境变量中填写 `BAIDU_MAP_AK`。

### 11.2 和风天气 Key 申请步骤

1. 打开和风天气开发平台。
2. 注册并完成开发者认证。
3. 创建项目。
4. 生成 API Key。
5. 根据需要确认免费套餐额度与接口权限。
6. 在项目环境变量中填写 `QWEATHER_API_KEY`。

### 11.3 环境变量清单

```bash
PORT=3000
BAIDU_MAP_AK=你的百度地图AK
QWEATHER_API_KEY=你的和风天气API_KEY
DATA_DIR=可选，自定义数据库持久化目录
```

### 11.4 本地联调文件说明

- 项目根目录已提供 `.env` 模板文件，默认不包含真实密钥。
- 真实联调前，需要手动将 `.env` 中的 `BAIDU_MAP_AK` 与 `QWEATHER_API_KEY` 替换为你自己申请的值。
- 建议将 `DATA_DIR` 设为长期可访问目录，例如 `D:\SmogDetectionData`，便于答辩时查看数据库文件。

## 12. 代码结构规划

```text
SmogDetectionAPP_htmlCSSJS/
├─ public/
│  ├─ index.html
│  ├─ styles.css
│  └─ app.js
├─ src/
│  ├─ config/
│  ├─ db/
│  ├─ routes/
│  ├─ services/
│  └─ utils/
├─ data/
├─ tests/
├─ .env.example
├─ package.json
├─ server.js
└─ ProjectRequirement.md
```

## 13. 测试方案

### 13.1 接口测试

- `POST /api/location` 写库成功并返回最新定位。
- `GET /api/location` 能取到最近定位。
- `GET /api/weather` 能在已有定位时返回天气、AQI 和 24 小时温湿度数据。
- 无定位记录时返回明确错误信息。

### 13.2 前端测试

- 页面在常见手机宽度下布局稳定。
- 定位成功、定位失败、接口超时都有状态提示。
- 刷新按钮能重新触发定位与天气更新。
- 折线图横轴、温度和湿度数据正确对应。

### 13.3 验收测试

- 满足定位功能评分要求。
- 满足界面美观和易操作要求。
- 满足天气与 AQI 数据动态展示要求。
- 满足编码完整可运行要求。

### 13.4 联调辅助验证

- `GET /api/config/public` 可查看当前是否已配置百度地图与和风天气。
- `GET /api/debug/storage` 可查看服务器已保存的定位记录数、天气快照数和最近缓存。
- `GET /api/debug/export` 可导出当前服务器存储数据，用于演示“先存服务器，再显客户端”。

## 14. 实验报告草稿结构

### 一、问题描述

- 雾霾对出行与健康的影响
- 建设本系统的目的与意义

### 二、方案设计

- 系统总体架构
- 前后端职责划分
- HTML5 移动端适配方案
- 服务器中转存储设计

### 三、数据获取

- 百度地图定位数据获取过程
- 和风天气天气与空气质量数据获取过程
- 接口字段整理

### 四、结果展示及分析

- 页面运行截图
- 定位与天气查询结果
- AQI 与图表展示效果分析
- 适配与异常处理分析

### 五、心得与体会

- 项目开发中的收获
- 技术难点与改进方向

## 15. 官方参考资料

- 百度地图 JavaScript 定位文档：<https://lbsyun.baidu.com/index.php?title=jspopularGL%2Fguide%2Fgeoloaction>
- 百度地图 AK 获取说明：<https://lbsyun.baidu.com/index.php?title=jspopularLiteV1%2Fguide%2Fgetkey>
- 和风天气项目与凭据文档：<https://dev.qweather.com/docs/configuration/project-and-key/>
- 和风天气逐小时天气文档：<https://dev.qweather.com/docs/api/weather/weather-hourly-forecast/>
- 和风天气实时空气质量文档：<https://dev.qweather.com/docs/api/air-quality/air-current/>
- 和风天气旧版空气质量接口弃用说明：<https://dev.qweather.com/docs/api/air-quality/webapi-v7-air-now/>

## 16. 真实联调检查清单

1. 在项目根目录 `.env` 中填写 `BAIDU_MAP_AK`、`QWEATHER_API_KEY`、`QWEATHER_API_HOST`、`DATA_DIR`。
2. 确认百度地图开放平台中已启用浏览器端 AK 与 JSAPI/JSAPI GL 服务。
3. 将实际访问地址加入百度地图 referer 白名单：
   - `http://localhost:3000`
   - 最终手机联调使用的 `frp-oil.com` 隧道域名
4. 启动项目：`npm start`。
5. 电脑端打开 `http://localhost:3000`，允许浏览器定位权限，完成“定位 -> `/api/location` 入库 -> `/api/weather` 拉取 -> 页面展示”主链路验证。
6. 检查页面中的“联调状态”区域是否显示百度地图和和风天气均为“已配置”。
7. 检查页面中的“服务器存储证明”区域是否出现最新定位记录数、天气快照数、最近入库城市与最近入库时间。
8. 打开 `GET /api/debug/storage` 或导出 `GET /api/debug/export`，确认服务器确实已存储定位与天气快照数据。
9. 开通 `frp-oil.com` 内网穿透隧道，将本地 `3000` 端口映射为可在手机端访问的公网地址。
10. 手机浏览器访问隧道地址，允许定位权限，检查页面是否可正常展示城市、天气、AQI、污染物和折线图。
11. 保存电脑端与手机端运行截图，以及导出的 JSON，作为答辩材料。

## 17. 局域网与手机实测说明

- 本项目最终手机端访问方式不是局域网 IP，而是通过 `frp-oil.com` 开通的内网穿透隧道地址。
- 使用隧道后，手机无需与电脑保持同一局域网，只需能访问隧道公网地址即可。
- 若手机端可以打开页面但定位失败，优先检查：
  - 百度地图 referer 白名单是否已加入当前 `frp-oil.com` 隧道域名
  - 手机浏览器是否允许定位权限
  - `frp-oil.com` 隧道是否正常转发到本地 `3000` 端口
  - 当前网络是否可访问百度地图脚本与和风天气接口
- 若隧道域名变更，需要同步更新百度地图白名单，否则定位功能可能失效。
- 实际答辩时建议同时准备：
  - 电脑端本地访问截图
  - 手机端通过 `frp-oil.com` 隧道访问截图
  - `/api/debug/export` 导出的 JSON 文件
  - 页面“服务器存储证明”区域截图
