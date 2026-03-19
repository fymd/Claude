# 抖音平台接入实现文档

## 概述

本文档描述了抖音平台接入模块的完整实现，包括OAuth2.0认证、视频发布、数据采集等功能。

## 文件结构

### 1. 平台适配器
**文件路径**: `services/publish/src/platforms/adapters/douyin.adapter.ts`

实现了完整的抖音平台适配器，包含以下功能：

#### 核心功能
- **OAuth2.0 认证流程**: 支持Access Token自动刷新
- **视频上传功能**: 支持分段上传大文件（分片大小5MB，最大100MB）
- **视频发布功能**: 完整的视频发布流程，包括描述、标签、封面等
- **统计数据获取**: 获取播放量、点赞数、评论数、分享数等
- **删除视频功能**: 支持删除已发布的视频
- **用户信息获取**: 获取用户基本信息和统计数据

#### 关键特性
- **分片上传**: 大文件自动分段上传，提高上传成功率和效率
- **Token自动刷新**: 提前5分钟检查Token有效期，自动刷新
- **完整的错误处理**: 详细的日志记录和错误处理机制
- **格式化处理**: 自动处理描述文本、话题标签等

#### 主要接口
```typescript
publish(request: PublishRequest): Promise<PublishResult>
updatePost(postId: string, content: any, account: PlatformAccount): Promise<PublishResult>
deletePost(postId: string, account: PlatformAccount): Promise<PublishResult>
getPostMetrics(postId: string, account: PlatformAccount): Promise<any>
getUserInfo(account: PlatformAccount): Promise<DouyinUserInfo>
getUserStats(account: PlatformAccount): Promise<any>
validateCredentials(account: PlatformAccount): Promise<boolean>
```

#### 私有方法
- `uploadVideo()`: 上传视频，支持单次和分段上传
- `uploadVideoSingle()`: 单次上传视频
- `uploadVideoInChunks()`: 分段上传大文件
- `uploadChunk()`: 上传单个分片
- `publishVideo()`: 发布视频到抖音
- `getAccessToken()`: 获取Access Token，支持缓存和刷新
- `refreshAccessToken()`: 刷新Access Token
- `formatDescription()`: 格式化描述文本

### 2. OAuth控制器
**文件路径**: `services/auth/src/controllers/douyin-oauth.controller.ts`

实现了完整的OAuth2.0认证流程控制器。

#### 核心端点
- `GET /oauth/douyin/authorize`: 生成授权URL
- `GET /oauth/douyin/callback`: 处理OAuth回调
- `POST /oauth/douyin/refresh`: 刷新Access Token
- `GET /oauth/douyin/check-token`: 检查Token有效性
- `GET /oauth/douyin/user-info`: 获取用户信息
- `GET /oauth/douyin/user-stats`: 获取用户统计数据
- `GET /oauth/douyin/video-stats`: 获取视频统计数据

#### OAuth流程
1. 用户访问授权URL
2. 抖音返回授权码
3. 后端使用授权码换取Access Token
4. 获取用户信息
5. 创建或更新用户和平台账号
6. 生成JWT Token并重定向到前端

#### 数据持久化
- 用户信息存储到数据库
- Access Token和Refresh Token加密存储
- Token过期时间记录
- 最后同步时间记录

### 3. 数据采集更新
**文件路径**: `services/analytics/src/data-collector/data-collector.service.ts`

更新了抖音相关的数据采集逻辑。

#### 主要更新
- `collectDouyinMetrics()`: 优先使用API获取用户指标，失败时降级到网页抓取
- `getDouyinStats()`: 优先使用API获取视频统计数据，失败时降级到网页抓取

#### 采集指标
- **用户指标**: 粉丝数、关注数、作品数、获赞数
- **视频指标**: 播放量、点赞数、评论数、分享数

#### 降级策略
1. 首先尝试使用官方API
2. API失败时使用Puppeteer网页抓取
3. 确保数据采集的高可用性

## 配置说明

### 环境变量配置

在 `.env` 文件中添加以下配置：

```bash
# 抖音开放平台配置
DOUYIN_APP_KEY=your_app_key
DOUYIN_APP_SECRET=your_app_secret
DOUYIN_REDIRECT_URI=http://localhost:3001/oauth/douyin/callback
DOUYIN_SCOPES=user.info,video.create

# 前端回调URL（用于OAuth回调后跳转）
FRONTEND_URL=http://localhost:3000
```

### 抖音开放平台申请

1. 访问 https://developer.open-douyin.com/
2. 注册开发者账号
3. 创建应用，获取 `appKey` 和 `appSecret`
4. 配置回调地址
5. 申请所需权限：`user.info`, `video.create`

## 使用示例

### 1. 发布视频到抖音

```typescript
import { PublishRequest } from '@media-platform/publish';

const request: PublishRequest = {
  content: {
    videos: ['https://example.com/video.mp4'],
    description: '这是视频描述',
    tags: ['标签1', '标签2'],
    cover_url: 'https://example.com/cover.jpg',
    share_desc: '分享描述',
    share_title: '分享标题',
  },
  account: platformAccount,
};

const result = await douyinAdapter.publish(request);

if (result.success) {
  console.log('视频发布成功:', result.postId);
  console.log('视频链接:', result.url);
}
```

### 2. 获取视频统计数据

```typescript
const metrics = await douyinAdapter.getPostMetrics(postId, account);

console.log('播放量:', metrics.views);
console.log('点赞数:', metrics.likes);
console.log('评论数:', metrics.comments);
console.log('分享数:', metrics.shares);
console.log('互动率:', metrics.engagement);
```

### 3. 删除视频

```typescript
const result = await douyinAdapter.deletePost(postId, account);

if (result.success) {
  console.log('视频删除成功');
}
```

### 4. OAuth授权流程

1. 前端调用：
```typescript
// 获取授权URL
const response = await fetch('/api/v1/oauth/douyin/authorize');
const { url, state } = await response.json();

// 跳转到授权页面
window.location.href = url;
```

2. 用户授权后，抖音会重定向到回调地址，携带授权码

3. 后端自动处理并生成JWT Token，重定向到前端

## API文档参考

### 抖音开放平台API

- **文档地址**: https://developer.open-douyin.com/
- **API版本**: v1.5
- **Base URL**: https://open.douyin.com

### 主要API端点

#### 用户相关
- `POST /v1.5/oauth/access_token/`: 获取Access Token
- `POST /v1.5/oauth/refresh_token/`: 刷新Access Token
- `GET /v1.5/user/info/`: 获取用户信息
- `GET /v1.5/user/data/`: 获取用户统计数据

#### 视频相关
- `POST /v1.5/video/upload/`: 上传视频
- `POST /v1.5/video/upload/init/`: 初始化分段上传
- `POST /v1.5/video/upload/part/`: 上传视频分片
- `POST /v1.5/video/upload/complete/`: 完成分段上传
- `POST /v1.5/video/create/`: 发布视频
- `POST /v1.5/video/delete/`: 删除视频
- `GET /v1.5/video/data/`: 获取视频统计数据

## 错误处理

### 常见错误码

| 错误码 | 说明 | 处理方式 |
|--------|------|----------|
| 0 | 成功 | 继续处理 |
| 10009 | 参数错误 | 检查请求参数 |
| 10010 | Access Token过期 | 刷新Token |
| 10011 | Refresh Token过期 | 重新授权 |
| 10012 | 权限不足 | 检查应用权限 |
| 10013 | 频率限制 | 降低请求频率 |
| 20001 | 视频文件过大 | 压缩或分段上传 |
| 20002 | 视频格式不支持 | 转换格式 |

### 日志记录

所有操作都有详细的日志记录，包括：
- 操作开始和结束时间
- 请求和响应数据
- 错误堆栈信息
- Token刷新记录

## 安全考虑

1. **Token加密**: Access Token和Refresh Token加密存储
2. **State验证**: OAuth流程使用随机state防止CSRF
3. **Token过期检查**: 提前5分钟检查Token有效期
4. **HTTPS**: 所有API调用使用HTTPS
5. **输入验证**: 所有用户输入都经过验证

## 性能优化

1. **分片上传**: 大文件分片上传，提高上传成功率
2. **Token缓存**: Access Token缓存，减少API调用
3. **并发控制**: 控制并发上传数量
4. **降级策略**: API失败时降级到网页抓取

## 测试建议

### 单元测试
- 测试Token刷新逻辑
- 测试分片上传逻辑
- 测试错误处理

### 集成测试
- 测试完整OAuth流程
- 测试视频发布流程
- 测试数据采集流程

### 压力测试
- 测试大文件上传
- 测试并发请求
- 测试Token刷新性能

## 维护建议

1. **定期检查**: 定期检查API版本更新
2. **监控日志**: 监控错误日志，及时处理问题
3. **性能监控**: 监控API响应时间
4. **Token管理**: 监控Token刷新频率，优化缓存策略

## 未来改进

1. **批量发布**: 支持批量视频发布
2. **草稿功能**: 支持保存草稿
3. **定时发布**: 支持定时发布视频
4. **视频编辑**: 支持视频编辑功能
5. **数据分析**: 更深入的数据分析和可视化

## 联系支持

如有问题或建议，请联系开发团队。

---

**最后更新**: 2026-03-18
**版本**: 1.0.0
