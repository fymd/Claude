# 📱 Media Platform - 自媒体多平台发布系统

一个功能完整的自媒体多平台发布系统，支持内容管理、媒体处理、定时发布、数据分析等功能。

## ✨ 功能特性

### 🎯 核心功能
- **多平台支持** - 小红书、微信公众号、抖音、快手、头条号等
- **内容管理** - 支持图文、视频等多种内容类型
- **智能发布** - 定时发布、批量发布、失败重试
- **媒体处理** - 视频转码、图片压缩、水印添加
- **数据分析** - 多维度数据统计、趋势分析、效果评估

### 🔧 技术特性
- **微服务架构** - 模块化设计，易于扩展
- **高并发处理** - 任务队列、异步处理
- **容器化部署** - Docker + Docker Compose
- **API文档** - 完整的 Swagger 文档
- **实时监控** - 日志、性能监控

## 🏗️ 系统架构

```
┌─────────────────────────────────────────────────────────────┐
│                        API Gateway                          │
│                        (Nginx)                              │
└─────────────────────┬───────────────────────────────────────┘
                      │
┌─────────────────────┼───────────────────────────────────────┐
│                     │                                       │
│  ┌─────────────────▼─────────────────┐   ┌─────────────────┐
│  │           Auth Service            │   │ Content Service │
│  │       (认证与权限管理)            │   │   (内容管理)     │
│  └───────────────────────────────────┘   └─────────────────┘
│                                                     │
│  ┌─────────────────▼─────────────────┐               │
│  │          Media Service            │               │
│  │       (媒体处理与存储)            │               │
│  └───────────────────────────────────┘               │
│                                                     │
│  ┌─────────────────▼─────────────────┐               │
│  │        Publish Service            │               │
│  │         (发布管理)                │               │
│  └───────────────────────────────────┘               │
│                                                     │
│  ┌─────────────────▼─────────────────┐               │
│  │      Analytics Service            │               │
│  │        (数据分析)                 │               │
│  └───────────────────────────────────┘               │
└───────────────────────────────────────────────────────┘
                      │
┌─────────────────────┼───────────────────────────────────────┐
│                     │                                       │
│  ┌─────────────────▼─────────────────┐   ┌─────────────────┐
│  │         PostgreSQL               │   │      Redis       │
│  │        (主数据库)                │   │  (缓存与队列)    │
│  └───────────────────────────────────┘   └─────────────────┘
│                                                     │
│  ┌─────────────────▼─────────────────┐               │
│  │           MinIO                   │               │
│  │        (对象存储)                │               │
│  └───────────────────────────────────┘               │
└───────────────────────────────────────────────────────┘
```

## 📦 技术栈

### 后端
- **Node.js 18+** - 运行时环境
- **TypeScript** - 类型安全的 JavaScript
- **NestJS** - 企业级 Node.js 框架
- **Prisma** - 现代数据库 ORM
- **Bull** - 任务队列管理
- **Redis** - 缓存与消息队列
- **PostgreSQL** - 主数据库

### 媒体处理
- **FFmpeg** - 视频处理
- **Sharp** - 图片处理
- **Puppeteer** - 网页抓取
- **MinIO** - 对象存储

### 部署运维
- **Docker** - 容器化
- **Docker Compose** - 容器编排
- **Nginx** - API 网关
- **PM2** - 进程管理

## 🚀 快速开始

### 环境要求
- Node.js 18.0+
- Docker & Docker Compose
- PostgreSQL 15+
- Redis 7+

### 1. 克隆项目
```bash
git clone https://github.com/your-repo/media-platform.git
cd media-platform
```

### 2. 一键设置
```bash
chmod +x scripts/setup.sh
./scripts/setup.sh
```

### 3. 配置环境变量
```bash
# 复制环境变量模板
cp database/.env.example .env

# 编辑配置
vim .env
```

### 4. 启动开发环境
```bash
# 方式1: 直接启动
npm run dev

# 方式2: 使用 Docker
npm run docker:up
```

### 5. 访问服务
- **API Gateway**: http://localhost
- **API 文档**: http://localhost/api/docs
- **数据库管理**: http://localhost:8001 (Redis Insight)
- **对象存储**: http://localhost:9001 (MinIO Console)

## 📖 API 文档

### 认证相关
```typescript
POST /api/v1/auth/login
POST /api/v1/auth/register
POST /api/v1/auth/refresh
GET  /api/v1/auth/profile
```

### 内容管理
```typescript
GET    /api/v1/content/posts
POST   /api/v1/content/posts
GET    /api/v1/content/posts/:id
PUT    /api/v1/content/posts/:id
DELETE /api/v1/content/posts/:id
```

### 媒体处理
```typescript
POST   /api/v1/media/upload
GET    /api/v1/media/:id
DELETE /api/v1/media/:id
GET    /api/v1/media/job/:jobId
```

### 发布管理
```typescript
POST   /api/v1/publish/tasks
GET    /api/v1/publish/tasks
GET    /api/v1/publish/tasks/:id
POST   /api/v1/publish/tasks/:id/cancel
POST   /api/v1/publish/tasks/:id/retry
```

### 数据分析
```typescript
POST   /api/v1/analytics/reports
GET    /api/v1/analytics/trends
GET    /api/v1/analytics/top-content
```

## 🔧 开发指南

### 项目结构
```
media-platform/
├── services/           # 微服务
│   ├── auth/          # 认证服务
│   ├── content/       # 内容管理服务
│   ├── media/         # 媒体处理服务
│   ├── publish/       # 发布服务
│   └── analytics/     # 数据分析服务
├── shared/            # 共享模块
├── database/          # 数据库相关
├── docker/            # Docker 配置
├── docs/              # 文档
└── scripts/           # 脚本工具
```

### 添加新平台支持
1. 在 `shared/src/types/platform.types.ts` 中添加平台类型
2. 在 `publish-service` 中创建平台适配器
3. 更新数据库种子数据
4. 添加相关的 API 集成

### 自定义媒体处理
1. 在 `media-service/src/processors/` 中添加处理器
2. 更新 `media.service.ts` 中的处理逻辑
3. 添加相应的队列任务

## 📊 数据模型

### 核心实体
- **User** - 用户管理
- **Content** - 内容管理
- **PlatformAccount** - 平台账号
- **PublishTask** - 发布任务
- **ContentStatistics** - 内容统计

### 关系图
```mermaid
erDiagram
    User ||--o{ Content : creates
    User ||--o{ PlatformAccount : owns
    User ||--o{ PublishTask : creates
    Content ||--o{ MediaAsset : contains
    Content ||--o{ PublishTask : published_as
    PlatformAccount ||--o{ PublishChannel : uses
    PublishTask ||--o{ PublishChannel : contains
    Content ||--o{ ContentStatistics : has
```

## 🔒 安全设计

### 认证授权
- JWT Token 认证
- OAuth2.0 第三方授权
- RBAC 权限控制
- API 访问限流

### 数据安全
- 敏感数据加密存储
- HTTPS 全链路加密
- SQL 注入防护
- XSS 攻击防护

## 📈 性能优化

### 缓存策略
- L1: 应用内存缓存
- L2: Redis 分布式缓存
- L3: CDN 边缘缓存

### 异步处理
- 媒体处理异步化
- 发布任务队列化
- 数据分析定时任务

## 🚀 部署方案

### 开发环境
```bash
npm run dev
```

### 生产环境
```bash
# 构建所有服务
npm run build

# 启动 Docker Compose
docker-compose -f docker/docker-compose.prod.yml up -d
```

### 环境配置
- **开发环境** (dev)
- **测试环境** (test)
- **预发布环境** (staging)
- **生产环境** (prod)

## 📝 开发计划

### Phase 1: 基础框架 ✅
- [x] API 服务搭建
- [x] 数据库设计
- [x] 认证系统
- [x] 任务队列

### Phase 2: 核心功能 ✅
- [x] 媒体处理模块
- [x] 发布管理模块
- [x] 数据分析模块

### Phase 3: 平台接入 🚧
- [x] 小红书接入
- [ ] 微信公众号接入
- [ ] 抖音/快手接入
- [ ] 头条号接入

### Phase 4: 高级功能
- [ ] AI 内容生成
- [ ] 智能推荐
- [ ] 实时通知
- [ ] 移动端应用

## 🤝 贡献指南

1. Fork 项目
2. 创建特性分支 (`git checkout -b feature/AmazingFeature`)
3. 提交更改 (`git commit -m 'Add some AmazingFeature'`)
4. 推送到分支 (`git push origin feature/AmazingFeature`)
5. 开启 Pull Request

## 📄 许可证

本项目采用 MIT 许可证 - 查看 [LICENSE](LICENSE) 文件了解详情

## 🙏 致谢

感谢所有为这个项目做出贡献的开发者和社区成员！

---

📧 联系我们: support@media-platform.com
🌐 官方网站: https://media-platform.com