import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { nanoid } from 'nanoid';

const prisma = new PrismaClient();

async function main() {
  console.log('Start seeding...');

  // Create default team
  const team = await prisma.team.upsert({
    where: { id: 'default-team' },
    update: {},
    create: {
      id: 'default-team',
      name: 'Default Team',
      description: 'Default team for the platform',
    },
  });

  // Create admin user
  const hashedPassword = await bcrypt.hash('admin123456', 10);
  const adminUser = await prisma.user.upsert({
    where: { email: 'admin@media-platform.com' },
    update: {},
    create: {
      id: 'admin-user',
      email: 'admin@media-platform.com',
      username: 'admin',
      displayName: 'Administrator',
      password: hashedPassword,
      role: 'OWNER',
      status: 'ACTIVE',
      teamId: team.id,
    },
  });

  // Create platforms
  const platforms = [
    {
      type: 'XIAOHONGSHU',
      name: 'xiaohongshu',
      displayName: '小红书',
      icon: '/icons/xiaohongshu.svg',
      supportedTypes: ['IMAGE', 'VIDEO'],
      features: ['draftSupport', 'mediaUpload', 'analytics'],
      apiVersion: 'v2',
    },
    {
      type: 'WECHAT',
      name: 'wechat',
      displayName: '微信公众号',
      icon: '/icons/wechat.svg',
      supportedTypes: ['ARTICLE', 'IMAGE', 'AUDIO', 'VIDEO'],
      features: ['draftSupport', 'mediaUpload', 'analytics', 'webhook'],
      apiVersion: 'v1',
      oauthConfig: {
        appId: process.env.WECHAT_APP_ID || '',
        appSecret: process.env.WECHAT_APP_SECRET || '',
        redirectUri: process.env.WECHAT_REDIRECT_URI || 'http://localhost:3001/oauth/wechat/callback',
        scope: 'snsapi_userinfo',
        authorizationUrl: 'https://open.weixin.qq.com/connect/oauth2/authorize',
        tokenUrl: 'https://api.weixin.qq.com/sns/oauth2/access_token',
        userInfoUrl: 'https://api.weixin.qq.com/sns/userinfo',
        apiBaseUrl: 'https://api.weixin.qq.com/cgi-bin',
        webhookUrl: '/oauth/wechat/webhook',
        token: process.env.WECHAT_TOKEN || 'media-platform-token',
        encodingAESKey: process.env.WECHAT_ENCODING_AES_KEY || '',
      },
    },
    {
      type: 'DOUYIN',
      name: 'douyin',
      displayName: '抖音',
      icon: '/icons/douyin.svg',
      supportedTypes: ['VIDEO'],
      features: ['mediaUpload', 'analytics'],
      apiVersion: 'v1',
    },
    {
      type: 'KUAISHOU',
      name: 'kuaishou',
      displayName: '快手',
      icon: '/icons/kuaishou.svg',
      supportedTypes: ['VIDEO'],
      features: ['mediaUpload', 'analytics'],
      apiVersion: 'v1',
    },
    {
      type: 'TOUTIAO',
      name: 'toutiao',
      displayName: '头条号',
      icon: '/icons/toutiao.svg',
      supportedTypes: ['ARTICLE', 'IMAGE', 'VIDEO'],
      features: ['draftSupport', 'mediaUpload', 'analytics', 'webhook'],
      apiVersion: 'v1',
    },
    {
      type: 'WEIBO',
      name: 'weibo',
      displayName: '微博',
      icon: '/icons/weibo.svg',
      supportedTypes: ['ARTICLE', 'IMAGE', 'VIDEO'],
      features: ['mediaUpload', 'analytics', 'webhook'],
      apiVersion: 'v2',
    },
  ];

  for (const platform of platforms) {
    await prisma.platform.upsert({
      where: { type: platform.type },
      update: {},
      create: platform,
    });
  }

  // Create categories
  const categories = [
    { name: '科技', description: '科技相关内容' },
    { name: '生活', description: '日常生活分享' },
    { name: '美食', description: '美食相关内容' },
    { name: '旅行', description: '旅行见闻分享' },
    { name: '时尚', description: '时尚潮流资讯' },
    { name: '娱乐', description: '娱乐八卦新闻' },
    { name: '教育', description: '教育知识分享' },
    { name: '健康', description: '健康养生资讯' },
  ];

  for (const category of categories) {
    await prisma.category.upsert({
      where: { name: category.name },
      update: {},
      create: category,
    });
  }

  // Create tags
  const tags = [
    '原创', '干货', '教程', '推荐', '分享', '经验', '攻略',
    '评测', '测评', '开箱', 'Vlog', '日常', '美食', '旅行',
    '摄影', '设计', '编程', 'AI', '科技', '数码', '游戏',
  ];

  for (const tagName of tags) {
    await prisma.tag.upsert({
      where: { name: tagName },
      update: {},
      create: { name: tagName },
    });
  }

  // Create system configs
  const systemConfigs = [
    {
      key: 'MAX_UPLOAD_SIZE',
      value: { value: 500 * 1024 * 1024 }, // 500MB
      description: '最大上传文件大小（字节）',
    },
    {
      key: 'SUPPORTED_IMAGE_FORMATS',
      value: { formats: ['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp'] },
      description: '支持的图片格式',
    },
    {
      key: 'SUPPORTED_VIDEO_FORMATS',
      value: { formats: ['mp4', 'mov', 'avi', 'wmv', 'flv'] },
      description: '支持的视频格式',
    },
    {
      key: 'SUPPORTED_AUDIO_FORMATS',
      value: { formats: ['mp3', 'amr', 'wma', 'm4a'] },
      description: '支持的音频格式',
    },
    {
      key: 'MAX_PUBLISH_ATTEMPTS',
      value: { value: 3 },
      description: '最大发布重试次数',
    },
    {
      key: 'PUBLISH_RATE_LIMIT',
      value: { perMinute: 10, perHour: 100 },
      description: '发布频率限制',
    },
    {
      key: 'WEBHOOK_TIMEOUT',
      value: { value: 30000 }, // 30 seconds
      description: 'Webhook 超时时间（毫秒）',
    },
    {
      key: 'WECHAT_ACCESS_TOKEN_CACHE_TTL',
      value: { value: 7140 }, // 119 minutes (2 hours - 1 minute)
      description: '微信Access Token缓存时间（秒）',
    },
    {
      key: 'WECHAT_MATERIAL_UPLOAD_LIMITS',
      value: {
        image: { maxSize: '2MB', formats: ['jpg', 'jpeg', 'png', 'gif', 'bmp'] },
        voice: { maxSize: '5MB', formats: ['mp3', 'wma', 'amr', 'm4a'], duration: 60 },
        video: { maxSize: '20MB', formats: ['mp4'], duration: 300 },
        thumb: { maxSize: '64KB', formats: ['jpg'] },
      },
      description: '微信素材上传限制',
    },
    {
      key: 'WECHAT_ARTICLE_LIMITS',
      value: { maxArticlesPerPost: 8, maxTitleLength: 64, maxDigestLength: 120 },
      description: '微信图文文章限制',
    },
    {
      key: 'WECHAT_TEMPLATE_MESSAGE_LIMITS',
      value: { maxDataItems: 20 },
      description: '微信模板消息限制',
    },
  ];

  for (const config of systemConfigs) {
    await prisma.systemConfig.upsert({
      where: { key: config.key },
      update: { value: config.value },
      create: config,
    });
  }

  // Create default auto-reply rules for WeChat
  const autoReplyRules = [
    {
      platformType: 'WECHAT',
      keyword: '你好',
      match_type: 'equal',
      msg_type: 'text',
      content: '你好！很高兴为您服务！\n您可以发送以下关键词获取帮助：\n- 帮助\n- 最新文章\n- 联系我们',
      priority: 1,
      enabled: true,
    },
    {
      platformType: 'WECHAT',
      keyword: '帮助',
      match_type: 'equal',
      msg_type: 'text',
      content: '功能介绍：\n1. 查看最新文章：发送"最新文章"\n2. 联系客服：发送"联系我们"\n3. 查看更多帮助：继续探索',
      priority: 1,
      enabled: true,
    },
    {
      platformType: 'WECHAT',
      keyword: '最新文章',
      match_type: 'equal',
      msg_type: 'text',
      content: '正在为您获取最新文章，请稍候...',
      priority: 1,
      enabled: true,
    },
    {
      platformType: 'WECHAT',
      keyword: '联系我们',
      match_type: 'equal',
      msg_type: 'text',
      content: '联系方式：\n客服电话：400-xxx-xxxx\n邮箱：service@example.com\n工作时间：9:00-18:00',
      priority: 1,
      enabled: true,
    },
  ];

  for (const rule of autoReplyRules) {
    // Store auto-reply rules in system config as a workaround
    await prisma.systemConfig.upsert({
      where: { key: `AUTO_REPLY_${rule.platformType}_${rule.keyword}` },
      update: { value: rule },
      create: {
        key: `AUTO_REPLY_${rule.platformType}_${rule.keyword}`,
        value: rule,
        description: `自动回复规则：${rule.keyword}`,
      },
    });
  }

  console.log('Seeding finished.');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });