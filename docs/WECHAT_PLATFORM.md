# 微信公众号平台接入模块

## 概述

本模块实现了微信公众号平台的完整接入功能，包括OAuth2.0认证、内容发布、素材上传、消息发送等功能。

## 功能特性

### 1. 平台适配器 (WechatAdapter)

位置: `services/publish/src/platforms/adapters/wechat.adapter.ts`

#### 核心功能

- **OAuth2.0认证流程**
  - 自动获取和刷新Access Token
  - Token缓存机制（提前5分钟刷新）
  - 支持多账号管理

- **素材上传**
  - `uploadImage()` - 上传图片素材
  - `uploadThumb()` - 上传缩略图
  - `uploadVoice()` - 上传语音素材
  - `uploadVideo()` - 上传视频素材

- **图文消息发布**
  - 支持单图文和多图文发布
  - 自动处理缩略图上传
  - 支持草稿保存和直接发布
  - 支持设置封面、摘要、作者等

- **模板消息发送**
  - `sendTemplateMessage()` - 发送模板消息
  - 支持自定义数据颜色

- **自动回复机制**
  - `setAutoReply()` - 设置自动回复规则
  - 支持关键词匹配（包含、完全匹配、正则）
  - 支持多种消息类型（文本、图片、语音、视频）

- **统计数据获取**
  - `getPostMetrics()` - 获取文章统计数据
  - 包括阅读量、点赞数、分享数、评论数
  - 计算互动率

- **文章删除**
  - `deletePost()` - 删除已发布的文章

#### Webhook支持

- `verifySignature()` - 验证微信服务器签名
- `parseXmlMessage()` - 解析XML消息
- `generateReplyXml()` - 生成回复XML

### 2. OAuth控制器 (WechatOAuthController)

位置: `services/auth/src/controllers/wechat-oauth.controller.ts`

#### API端点

##### 授权相关

- `GET /oauth/wechat/authorize` - 生成微信授权URL
  - 参数: `redirect_uri`, `scope`, `state`
  - 返回: 授权URL和state

- `GET /oauth/wechat/callback` - 处理OAuth回调
  - 参数: `code`, `state`
  - 流程: 获取token -> 获取用户信息 -> 创建/更新用户 -> 生成JWT -> 重定向

- `POST /oauth/wechat/refresh` - 刷新Access Token
  - 参数: `refresh_token`
  - 返回: 新的access_token和expires_in

- `GET /oauth/wechat/check-token` - 检查Token有效性
  - 参数: `access_token`, `openid`
  - 返回: token是否有效

##### Webhook相关

- `GET /oauth/wechat/webhook/verify` - 验证微信服务器配置
  - 参数: `signature`, `timestamp`, `nonce`, `echostr`
  - 返回: echostr（验证通过）

- `POST /oauth/wechat/webhook` - 处理微信消息推送
  - 处理文本消息
  - 处理图片消息
  - 处理语音消息
  - 处理视频消息
  - 处理事件消息（关注、取消关注、菜单点击等）

##### API调用相关

- `GET /oauth/wechat/access-token` - 获取公众号API调用Token
  - 自动缓存token（2小时有效期）
  - 自动刷新机制

### 3. 数据库初始化

位置: `database/prisma/seed.ts`

#### 平台配置

```typescript
{
  type: 'WECHAT',
  name: 'wechat',
  displayName: '微信公众号',
  icon: '/icons/wechat.svg',
  supportedTypes: ['ARTICLE', 'IMAGE', 'AUDIO', 'VIDEO'],
  features: ['draftSupport', 'mediaUpload', 'analytics', 'webhook'],
  apiVersion: 'v1',
  oauthConfig: {
    appId: process.env.WECHAT_APP_ID,
    appSecret: process.env.WECHAT_APP_SECRET,
    redirectUri: process.env.WECHAT_REDIRECT_URI,
    scope: 'snsapi_userinfo',
    authorizationUrl: 'https://open.weixin.qq.com/connect/oauth2/authorize',
    tokenUrl: 'https://api.weixin.qq.com/sns/oauth2/access_token',
    userInfoUrl: 'https://api.weixin.qq.com/sns/userinfo',
    apiBaseUrl: 'https://api.weixin.qq.com/cgi-bin',
    webhookUrl: '/oauth/wechat/webhook',
    token: process.env.WECHAT_TOKEN,
    encodingAESKey: process.env.WECHAT_ENCODING_AES_KEY,
  },
}
```

#### 默认自动回复规则

- "你好" - 欢迎消息
- "帮助" - 功能介绍
- "最新文章" - 获取文章列表
- "联系我们" - 联系方式

#### 系统配置

- 素材上传限制（图片、语音、视频、缩略图）
- Access Token缓存时间
- 文章发布限制
- 模板消息限制

## 环境变量配置

在 `.env` 文件中添加以下配置：

```bash
# 微信公众号配置
WECHAT_APP_ID="your-wechat-app-id"
WECHAT_APP_SECRET="your-wechat-app-secret"
WECHAT_REDIRECT_URI="http://your-domain.com/oauth/wechat/callback"
WECHAT_TOKEN="media-platform-token"
WECHAT_ENCODING_AES_KEY="your-wechat-encoding-aes-key"
WECHAT_SCOPE="snsapi_userinfo"

# 前端地址（用于OAuth回调重定向）
FRONTEND_URL="http://localhost:3000"
```

## 使用示例

### 1. 发布图文消息

```typescript
const content = {
  title: '文章标题',
  author: '作者名称',
  digest: '文章摘要（120字以内）',
  content: '<p>文章HTML内容</p>',
  content_source_url: '原文链接',
  thumbnail: '缩略图URL或本地路径',
  show_cover_pic: 1, // 0或1，是否显示封面
  need_open_comment: 1, // 是否开启评论
  only_fans_can_comment: 0, // 是否仅粉丝可评论
};

const result = await wechatAdapter.publish({ content, account });
```

### 2. 发送模板消息

```typescript
const message = {
  touser: '用户openid',
  template_id: '模板ID',
  url: '点击跳转的URL',
  topcolor: '#FF0000',
  data: {
    first: { value: '恭喜您！', color: '#173177' },
    keyword1: { value: '订单号123', color: '#173177' },
    remark: { value: '感谢您的使用！', color: '#173177' },
  },
};

await wechatAdapter.sendTemplateMessage(message, account);
```

### 3. 设置自动回复

```typescript
const rule = {
  keyword: '你好',
  match_type: 'equal', // 'equal' | 'contain' | 'regex'
  msg_type: 'text',
  content: '您好，很高兴为您服务！',
};

await wechatAdapter.setAutoReply(rule, account);
```

### 4. 上传素材

```typescript
// 上传图片
const imageResult = await wechatAdapter.uploadImage(
  'https://example.com/image.jpg',
  account
);

// 上传视频
const videoResult = await wechatAdapter.uploadVideo(
  'https://example.com/video.mp4',
  '视频标题',
  '视频描述',
  account
);
```

### 5. 获取统计数据

```typescript
const metrics = await wechatAdapter.getPostMetrics('文章ID', account);
console.log({
  views: metrics.views,        // 阅读人数
  likes: metrics.likes,        // 点赞数
  shares: metrics.shares,      // 分享数
  comments: metrics.comments,   // 评论数
  engagement: metrics.engagement, // 互动率
});
```

## 微信API文档参考

- [公众平台基础消息接口](https://developers.weixin.qq.com/doc/offiaccount/Basic_Information/Get_access_token.html)
- [素材管理](https://developers.weixin.qq.com/doc/offiaccount/Asset_Management/New_temporary_materials.html)
- [图文消息](https://developers.weixin.qq.com/doc/offiaccount/Publish_Manage/Publish.html)
- [模板消息](https://developers.weixin.qq.com/doc/offiaccount/Message_Management/Template_Message_Interface.html)
- [数据统计](https://developers.weixin.qq.com/doc/offiaccount/Analytics/Behavior_Analysis.html)

## 依赖项

已添加到 `package.json`:

```json
{
  "dependencies": {
    "@nestjs/axios": "^3.0.1",
    "axios": "^1.6.2",
    "xml2js": "^0.6.2"
  },
  "devDependencies": {
    "@types/xml2js": "^0.4.14"
  }
}
```

## 注意事项

1. **Access Token限制**: 微信Access Token有效期为2小时，且有调用频率限制
2. **素材大小限制**:
   - 图片: 最大2MB
   - 语音: 最大5MB，时长60秒
   - 视频: 最大20MB，时长300秒
   - 缩略图: 最大64KB
3. **图文消息限制**: 每次最多8篇文章
4. **API频率限制**: 注意微信API的调用频率限制，避免被封禁
5. **测试环境**: 建议使用微信测试号进行开发和测试

## 错误处理

所有API调用都包含完整的错误处理，错误信息会记录到日志中。常见错误码：

- `40001` - AppSecret错误或AppSecret不属于该公众号
- `40002` - 不合法的凭证类型
- `42001` - access_token超时
- `40013` - 不合法的AppID
- `40014` - 不合法的access_token

## 后续优化

- [ ] 添加素材管理界面
- [ ] 支持富文本编辑器
- [ ] 添加预览功能
- [ ] 支持定时发布
- [ ] 添加更多统计维度
- [ ] 实现粉丝管理功能

## 技术支持

如有问题，请查看：
1. 微信公众平台官方文档
2. 项目日志文件
3. API响应的错误码和错误信息
