# 🚀 快速开始指南

本指南将帮助您在 10 分钟内搭建并运行 Media Platform。

## 📋 前置要求

确保您的系统已安装：
- Node.js 18.0+
- Docker 20.0+
- Docker Compose 2.0+

## ⚡ 一键启动

### 1. 克隆项目
```bash
git clone https://github.com/your-repo/media-platform.git
cd media-platform
```

### 2. 执行安装脚本
```bash
# Mac/Linux
chmod +x scripts/setup.sh
./scripts/setup.sh

# Windows
npm run setup
```

### 3. 启动开发环境
```bash
# Mac/Linux
chmod +x scripts/dev.sh
./scripts/dev.sh

# Windows
npm run dev
```

## 🎯 验证安装

访问以下地址确认服务运行正常：

- **API 文档**: http://localhost/api/docs
- **健康检查**: http://localhost/health
- **Redis**: http://localhost:8001
- **MinIO**: http://localhost:9001 (账号: minioadmin/minioadmin123)

## 🔑 首次使用

### 1. 创建管理员账号
```bash
# 默认管理员账号
邮箱: admin@media-platform.com
密码: admin123456
```

### 2. 登录系统
```bash
curl -X POST http://localhost/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{
    "email": "admin@media-platform.com",
    "password": "admin123456"
  }'
```

### 3. 上传测试文件
```bash
curl -X POST http://localhost/api/v1/media/upload \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -F "file=@test-image.jpg"
```

## 📱 平台接入配置

### 小红书
1. 在 `.env` 文件中配置：
```bash
XIAOHONGSHU_CLIENT_ID=your_client_id
XIAOHONGSHU_CLIENT_SECRET=your_client_secret
```

2. 绑定账号：
```bash
curl -X POST http://localhost/api/v1/platforms/xiaohongshu/bind \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "code": "oauth_code_from_callback"
  }'
```

## 🛠️ 开发调试

### 查看日志
```bash
# 查看所有服务日志
npm run docker:logs

# 查看特定服务日志
docker logs media-platform-auth
```

### 数据库操作
```bash
# 查看数据库
cd database
npm run db:studio

# 重置数据库
npm run db:reset

# 添加新迁移
npm run migrate
```

## ❓ 常见问题

### Q: 端口被占用？
A: 修改 `docker/docker-compose.yml` 中的端口映射

### Q: 内存不足？
A: 调整 Docker Desktop 内存限制（建议 4GB+）

### Q: 上传失败？
A: 检查 `UPLOAD_DIR` 权限和磁盘空间

### Q: 认证失败？
A: 确认 JWT_SECRET 配置正确

## 🎯 下一步

- 阅读 [完整文档](README.md)
- 查看 [API 文档](http://localhost/api/docs)
- 了解 [系统架构](docs/architecture.md)
- 参与 [社区讨论](https://github.com/your-repo/media-platform/discussions)

## 📞 获取帮助

- 📧 邮箱: support@media-platform.com
- 💬 微信群: 扫描二维码加入
- 🐛 问题反馈: [GitHub Issues](https://github.com/your-repo/media-platform/issues)