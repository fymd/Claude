/**
 * 微信公众号相关的类型定义
 */

/**
 * 微信公众号内容结构
 */
export interface WechatArticle {
  title: string;
  author?: string;
  digest?: string;
  content: string;
  content_source_url?: string;
  thumb_media_id?: string;
  show_cover_pic?: 0 | 1;
  url?: string;
  thumb_url?: string;
  need_open_comment?: 0 | 1;
  only_fans_can_comment?: 0 | 1;
}

/**
 * 图文消息结构
 */
export interface WechatNewsMessage {
  articles: WechatArticle[];
}

/**
 * 模板消息数据
 */
export interface WechatTemplateMessage {
  touser: string;
  template_id: string;
  url?: string;
  topcolor?: string;
  data: Record<string, { value: string; color?: string }>;
}

/**
 * 自动回复规则
 */
export interface AutoReplyRule {
  keyword?: string;
  match_type?: 'contain' | 'equal' | 'regex';
  msg_type: 'text' | 'image' | 'voice' | 'video' | 'news';
  content?: string;
  media_id?: string;
}

/**
 * 素材上传结果
 */
export interface MaterialUploadResult {
  type: 'image' | 'voice' | 'video' | 'thumb';
  media_id: string;
  url?: string;
  created_at?: number;
}

/**
 * 微信公众号API响应
 */
export interface WechatApiResponse<T = any> {
  errcode: number;
  errmsg: string;
  [key: string]: T;
}

/**
 * 微信用户信息
 */
export interface WechatUserInfo {
  openid: string;
  nickname: string;
  sex: number;
  province: string;
  city: string;
  country: string;
  headimgurl: string;
  privilege: string[];
  unionid?: string;
}

/**
 * Access Token响应
 */
export interface WechatAccessTokenResponse {
  access_token: string;
  expires_in: number;
  refresh_token: string;
  openid: string;
  scope: string;
  unionid?: string;
  errcode?: number;
  errmsg?: string;
}

/**
 * 刷新Token响应
 */
export interface WechatRefreshTokenResponse {
  access_token: string;
  expires_in: number;
  refresh_token: string;
  openid: string;
  scope: string;
  errcode?: number;
  errmsg?: string;
}

/**
 * 获取用户信息响应
 */
export interface WechatUserInfoResponse extends WechatUserInfo {
  errcode?: number;
  errmsg?: string;
}

/**
 * 发布状态
 */
export interface WechatPublishStatus {
  publish_id: string;
  article_id: string;
  index: number;
  status: string;
  msg_data_id?: string;
  errcode?: number;
  errmsg?: string;
}

/**
 * 文章统计数据
 */
export interface WechatArticleStats {
  msg_id: string;
  int_page_read_user: number;  // 图文页（点击）阅读人数
  int_page_read_count: number; // 图文页的阅读次数
  ori_page_read_user: number;  // 原文页（点击）阅读人数
  ori_page_read_count: number; // 原文页的阅读次数
  share_user: number;          // 分享的人数
  share_count: number;         // 分享的次数
  add_to_fav_user: number;     // 收藏的人数
  add_to_fav_count: number;    // 收藏的次数
  like_user: number;            // 点赞的人数
  like_count: number;           // 点赞的次数
}
