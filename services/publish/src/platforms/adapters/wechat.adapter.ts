import { Injectable, Logger } from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import { firstValueFrom } from 'rxjs';
import { PlatformAdapter, PublishRequest, PublishResult } from '../interfaces/platform-adapter.interface';
import { PlatformType, PlatformAccount } from '@media-platform/shared';
import * as crypto from 'crypto';
import {
  WechatArticle,
  WechatNewsMessage,
  WechatTemplateMessage,
  AutoReplyRule,
  MaterialUploadResult,
  WechatApiResponse,
} from '../types/wechat.types';

@Injectable()
export class WechatAdapter implements PlatformAdapter {
  private readonly logger = new Logger(WechatAdapter.name);
  private readonly baseUrl = 'https://api.weixin.qq.com/cgi-bin';
  private readonly apiVersion = 'v1';

  // Access token缓存
  private accessTokenCache: Map<string, { token: string; expiresAt: number }> = new Map();

  constructor(private httpService: HttpService) {}

  getPlatformType(): PlatformType {
    return PlatformType.WECHAT;
  }

  /**
   * 发布图文消息到微信公众号
   */
  async publish(request: PublishRequest): Promise<PublishResult> {
    try {
      const { content, account } = request;

      // 准备图文消息数据
      const articles: WechatArticle[] = [];
      const contentItems = Array.isArray(content) ? content : [content];

      for (const item of contentItems) {
        // 如果有缩略图且未上传，先上传缩略图
        let thumbMediaId = item.thumb_media_id;
        if (item.thumbnail && !thumbMediaId) {
          const thumbResult = await this.uploadThumb(item.thumbnail, account);
          thumbMediaId = thumbResult.media_id;
        }

        const article: WechatArticle = {
          title: item.title || '未命名文章',
          author: item.author || '管理员',
          digest: item.digest || item.description?.substring(0, 120),
          content: item.content || item.description || '',
          content_source_url: item.content_source_url || item.url,
          thumb_media_id: thumbMediaId,
          show_cover_pic: item.show_cover_pic !== undefined ? item.show_cover_pic : 1,
          need_open_comment: item.need_open_comment,
          only_fans_can_comment: item.only_fans_can_comment,
        };

        articles.push(article);
      }

      // 上传图片素材（如果有的话）
      const uploadedImages = new Map<string, string>();
      if (content.images && content.images.length > 0) {
        for (const imageUrl of content.images) {
          try {
            const result = await this.uploadImage(imageUrl, account);
            uploadedImages.set(imageUrl, result.url);
          } catch (error) {
            this.logger.warn(`Failed to upload image ${imageUrl}:`, error);
          }
        }
      }

      // 替换文章内容中的图片链接
      for (const article of articles) {
        for (const [original, wechatUrl] of uploadedImages) {
          article.content = article.content.replace(original, wechatUrl);
        }
      }

      // 发布图文消息
      const result = await this.publishNews({ articles }, account);

      if (result.success) {
        return {
          success: true,
          postId: result.postId,
          url: result.url,
          message: '发布到微信公众号成功',
          metadata: {
            media_id: result.postId,
            article_count: articles.length,
          },
        };
      } else {
        return result;
      }
    } catch (error) {
      this.logger.error('Failed to publish to Wechat:', error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  }

  /**
   * 更新已发布的文章
   */
  async updatePost(postId: string, content: any, account: PlatformAccount): Promise<PublishResult> {
    try {
      const accessToken = await this.getAccessToken(account);

      // 微信公众号不直接支持更新已发布的文章
      // 需要先删除原文章，然后重新发布
      const deleteResult = await this.deletePost(postId, account);
      if (!deleteResult.success) {
        return deleteResult;
      }

      // 重新发布
      return await this.publish({ content, account });
    } catch (error) {
      this.logger.error('Failed to update Wechat post:', error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  }

  /**
   * 删除已发布的文章
   */
  async deletePost(postId: string, account: PlatformAccount): Promise<PublishResult> {
    try {
      const accessToken = await this.getAccessToken(account);

      const response = await firstValueFrom(
        this.httpService.post(`${this.baseUrl}/draft/delete?access_token=${accessToken}`, {
          media_id: postId,
        })
      );

      const result = response.data as WechatApiResponse;

      if (result.errcode === 0) {
        this.logger.log(`Successfully deleted Wechat post: ${postId}`);
        return {
          success: true,
          message: '文章删除成功',
        };
      } else {
        throw new Error(result.errmsg || 'Delete failed');
      }
    } catch (error) {
      this.logger.error('Failed to delete Wechat post:', error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  }

  /**
   * 获取文章统计数据
   */
  async getPostMetrics(postId: string, account: PlatformAccount): Promise<any> {
    try {
      const accessToken = await this.getAccessToken(account);

      // 获取文章统计数据
      const response = await firstValueFrom(
        this.httpService.get(`${this.baseUrl}/datacube/getarticlesummary?access_token=${accessToken}`, {
          params: {
            begin_date: this.getDateString(-7), // 7天前
            end_date: this.getDateString(0),    // 今天
          },
        })
      );

      const result = response.data as WechatApiResponse;

      if (result.errcode === 0) {
        const articleData = result.list?.find((item: any) => item.msg_id === postId);

        return {
          views: articleData?.int_page_read_user || 0,
          likes: articleData?.like_user || 0,
          shares: articleData?.share_user || 0,
          comments: articleData?.comment_user || 0,
          impressions: articleData?.int_page_read_count || 0,
          engagement: this.calculateEngagement(
            articleData?.int_page_read_user || 0,
            articleData?.like_user || 0,
            articleData?.share_user || 0
          ),
        };
      } else {
        throw new Error(result.errmsg || 'Get metrics failed');
      }
    } catch (error) {
      this.logger.error('Failed to get Wechat metrics:', error);
      throw error;
    }
  }

  /**
   * 验证凭证
   */
  async validateCredentials(account: PlatformAccount): Promise<boolean> {
    try {
      const accessToken = await this.getAccessToken(account);

      // 测试API调用
      const response = await firstValueFrom(
        this.httpService.get(`${this.baseUrl}/get_current_selfmenu_info?access_token=${accessToken}`)
      );

      const result = response.data as WechatApiResponse;
      return result.errcode === 0 || result.errcode === 46003; // 46003表示未设置菜单，也是有效的
    } catch (error) {
      this.logger.error('Failed to validate Wechat credentials:', error);
      return false;
    }
  }

  /**
   * 上传图片素材
   */
  async uploadImage(imageUrl: string, account: PlatformAccount): Promise<MaterialUploadResult> {
    try {
      const accessToken = await this.getAccessToken(account);

      // 如果是URL，需要先下载图片
      let imageBuffer: Buffer;
      let contentType: string;

      if (imageUrl.startsWith('http')) {
        const imageResponse = await firstValueFrom(this.httpService.get(imageUrl, { responseType: 'arraybuffer' }));
        imageBuffer = Buffer.from(imageResponse.data);
        contentType = imageResponse.headers['content-type'] || 'image/jpeg';
      } else {
        // 本地文件
        const fs = await import('fs/promises');
        imageBuffer = await fs.readFile(imageUrl);
        contentType = 'image/jpeg';
      }

      const formData = new FormData();
      formData.append('media', new Blob([imageBuffer], { type: contentType }), 'image.jpg');

      const response = await firstValueFrom(
        this.httpService.post(`${this.baseUrl}/material/add_material?access_token=${accessToken}&type=image`, formData, {
          headers: {
            'Content-Type': 'multipart/form-data',
          },
        })
      );

      const result = response.data as WechatApiResponse<MaterialUploadResult>;

      if (result.errcode === 0) {
        return {
          type: 'image',
          media_id: result.media_id,
          url: result.url,
          created_at: result.created_at,
        };
      } else {
        throw new Error(result.errmsg || 'Upload image failed');
      }
    } catch (error) {
      this.logger.error('Failed to upload image to Wechat:', error);
      throw error;
    }
  }

  /**
   * 上传缩略图
   */
  async uploadThumb(imageUrl: string, account: PlatformAccount): Promise<MaterialUploadResult> {
    try {
      const accessToken = await this.getAccessToken(account);

      let imageBuffer: Buffer;
      if (imageUrl.startsWith('http')) {
        const imageResponse = await firstValueFrom(this.httpService.get(imageUrl, { responseType: 'arraybuffer' }));
        imageBuffer = Buffer.from(imageResponse.data);
      } else {
        const fs = await import('fs/promises');
        imageBuffer = await fs.readFile(imageUrl);
      }

      const formData = new FormData();
      formData.append('media', new Blob([imageBuffer], { type: 'image/jpeg' }), 'thumb.jpg');

      const response = await firstValueFrom(
        this.httpService.post(`${this.baseUrl}/material/add_material?access_token=${accessToken}&type=thumb`, formData, {
          headers: {
            'Content-Type': 'multipart/form-data',
          },
        })
      );

      const result = response.data as WechatApiResponse<MaterialUploadResult>;

      if (result.errcode === 0) {
        return {
          type: 'thumb',
          media_id: result.media_id,
          created_at: result.created_at,
        };
      } else {
        throw new Error(result.errmsg || 'Upload thumb failed');
      }
    } catch (error) {
      this.logger.error('Failed to upload thumb to Wechat:', error);
      throw error;
    }
  }

  /**
   * 上传语音素材
   */
  async uploadVoice(audioUrl: string, account: PlatformAccount): Promise<MaterialUploadResult> {
    try {
      const accessToken = await this.getAccessToken(account);

      let audioBuffer: Buffer;
      if (audioUrl.startsWith('http')) {
        const audioResponse = await firstValueFrom(this.httpService.get(audioUrl, { responseType: 'arraybuffer' }));
        audioBuffer = Buffer.from(audioResponse.data);
      } else {
        const fs = await import('fs/promises');
        audioBuffer = await fs.readFile(audioUrl);
      }

      const formData = new FormData();
      formData.append('media', new Blob([audioBuffer], { type: 'audio/amr' }), 'voice.amr');

      const response = await firstValueFrom(
        this.httpService.post(`${this.baseUrl}/material/add_material?access_token=${accessToken}&type=voice`, formData, {
          headers: {
            'Content-Type': 'multipart/form-data',
          },
        })
      );

      const result = response.data as WechatApiResponse<MaterialUploadResult>;

      if (result.errcode === 0) {
        return {
          type: 'voice',
          media_id: result.media_id,
          created_at: result.created_at,
        };
      } else {
        throw new Error(result.errmsg || 'Upload voice failed');
      }
    } catch (error) {
      this.logger.error('Failed to upload voice to Wechat:', error);
      throw error;
    }
  }

  /**
   * 上传视频素材
   */
  async uploadVideo(videoUrl: string, title: string, introduction: string, account: PlatformAccount): Promise<MaterialUploadResult> {
    try {
      const accessToken = await this.getAccessToken(account);

      let videoBuffer: Buffer;
      if (videoUrl.startsWith('http')) {
        const videoResponse = await firstValueFrom(this.httpService.get(videoUrl, { responseType: 'arraybuffer' }));
        videoBuffer = Buffer.from(videoResponse.data);
      } else {
        const fs = await import('fs/promises');
        videoBuffer = await fs.readFile(videoUrl);
      }

      const formData = new FormData();
      formData.append('media', new Blob([videoBuffer], { type: 'video/mp4' }), 'video.mp4');
      formData.append('description', JSON.stringify({ title, introduction }));

      const response = await firstValueFrom(
        this.httpService.post(`${this.baseUrl}/material/add_material?access_token=${accessToken}&type=video`, formData, {
          headers: {
            'Content-Type': 'multipart/form-data',
          },
        })
      );

      const result = response.data as WechatApiResponse<MaterialUploadResult>;

      if (result.errcode === 0) {
        return {
          type: 'video',
          media_id: result.media_id,
          created_at: result.created_at,
        };
      } else {
        throw new Error(result.errmsg || 'Upload video failed');
      }
    } catch (error) {
      this.logger.error('Failed to upload video to Wechat:', error);
      throw error;
    }
  }

  /**
   * 发送模板消息
   */
  async sendTemplateMessage(message: WechatTemplateMessage, account: PlatformAccount): Promise<boolean> {
    try {
      const accessToken = await this.getAccessToken(account);

      const response = await firstValueFrom(
        this.httpService.post(`${this.baseUrl}/message/template/send?access_token=${accessToken}`, message)
      );

      const result = response.data as WechatApiResponse<{ msgid: string }>;

      if (result.errcode === 0) {
        this.logger.log(`Template message sent successfully, msgid: ${result.msgid}`);
        return true;
      } else {
        throw new Error(result.errmsg || 'Send template message failed');
      }
    } catch (error) {
      this.logger.error('Failed to send template message:', error);
      throw error;
    }
  }

  /**
   * 设置自动回复规则
   */
  async setAutoReply(rule: AutoReplyRule, account: PlatformAccount): Promise<boolean> {
    try {
      const accessToken = await this.getAccessToken(account);

      const response = await firstValueFrom(
        this.httpService.post(`${this.baseUrl}/custom_service/add_kfaccount?access_token=${accessToken}`, {
          kf_account: rule.keyword || 'default',
          nickname: '自动回复',
          password: crypto.createHash('md5').update('default').digest('hex'),
        })
      );

      const result = response.data as WechatApiResponse;

      // 获取当前的自动回复规则
      const currentRules = await firstValueFrom(
        this.httpService.get(`${this.baseUrl}/custom_service/get_auto_reply_rule?access_token=${accessToken}`)
      );

      // 添加新规则
      const newRules = {
        add_autoreply_rule: {
          rule: rule.keyword || 'default',
          keyword_list: rule.keyword ? [{ type: rule.match_type || 'contain', match_mode: 'all', content: rule.keyword }] : [],
          reply_mode: rule.msg_type,
          reply_content: rule.content,
          reply_media_id: rule.media_id,
        },
      };

      const updateResponse = await firstValueFrom(
        this.httpService.post(`${this.baseUrl}/custom_service/set_autoreply_rule?access_token=${accessToken}`, newRules)
      );

      return updateResponse.data.errcode === 0;
    } catch (error) {
      this.logger.error('Failed to set auto reply:', error);
      return false;
    }
  }

  /**
   * 验证微信服务器签名（用于webhook）
   */
  verifySignature(signature: string, timestamp: string, nonce: string, token: string): boolean {
    const arr = [token, timestamp, nonce].sort();
    const str = arr.join('');
    const sha1 = crypto.createHash('sha1').update(str).digest('hex');
    return sha1 === signature;
  }

  /**
   * 解析微信XML消息
   */
  parseXmlMessage(xml: string): any {
    const xml2js = require('xml2js');
    return new Promise((resolve, reject) => {
      xml2js.parseString(xml, { explicitArray: false }, (err: any, result: any) => {
        if (err) reject(err);
        else resolve(result.xml);
      });
    });
  }

  /**
   * 生成回复XML消息
   */
  generateReplyXml(toUser: string, fromUser: string, content: string, type: 'text' | 'image' | 'voice' | 'video' = 'text'): string {
    let xml = `<xml>
<ToUserName><![CDATA[${toUser}]]></ToUserName>
<FromUserName><![CDATA[${fromUser}]]></FromUserName>
<CreateTime>${Math.floor(Date.now() / 1000)}</CreateTime>
<MsgType><![CDATA[${type}]]></MsgType>`;

    if (type === 'text') {
      xml += `<Content><![CDATA[${content}]]></Content>`;
    } else {
      xml += `<MediaId><![CDATA[${content}]]></MediaId>`;
    }

    xml += '</xml>';
    return xml;
  }

  /**
   * 发布图文消息（内部方法）
   */
  private async publishNews(message: WechatNewsMessage, account: PlatformAccount): Promise<PublishResult> {
    try {
      const accessToken = await this.getAccessToken(account);

      // 先保存草稿
      const draftResponse = await firstValueFrom(
        this.httpService.post(`${this.baseUrl}/draft/add?access_token=${accessToken}`, { articles: message.articles })
      );

      const draftResult = draftResponse.data as WechatApiResponse<{ media_id: string }>;

      if (draftResult.errcode !== 0) {
        throw new Error(draftResult.errmsg || 'Create draft failed');
      }

      const mediaId = draftResult.media_id;

      // 发布草稿
      const publishResponse = await firstValueFrom(
        this.httpService.post(`${this.baseUrl}/freepublish/submit?access_token=${accessToken}`, { media_id })
      );

      const publishResult = publishResponse.data as WechatApiResponse<{ publish_id: string; msg_id: string; msg_data_id: string }>;

      if (publishResult.errcode === 0) {
        // 获取发布结果
        const result = await this.getPublishResult(publishResult.publish_id, accessToken);

        return {
          success: true,
          postId: result.msg_id || mediaId,
          url: result.msg_data_id ? `https://mp.weixin.qq.com/s/${result.msg_data_id}` : undefined,
          message: '发布成功',
          metadata: {
            publish_id: publishResult.publish_id,
            msg_data_id: result.msg_data_id,
          },
        };
      } else {
        throw new Error(publishResult.errmsg || 'Publish failed');
      }
    } catch (error) {
      this.logger.error('Failed to publish news:', error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  }

  /**
   * 获取发布结果
   */
  private async getPublishResult(publishId: string, accessToken: string): Promise<any> {
    try {
      const response = await firstValueFrom(
        this.httpService.post(`${this.baseUrl}/freepublish/get?access_token=${accessToken}`, { publish_id: publishId })
      );

      const result = response.data as WechatApiResponse;

      if (result.errcode === 0) {
        return result.publish_status || {};
      } else if (result.errcode === 43007) {
        // 发布中，稍后重试
        await new Promise(resolve => setTimeout(resolve, 2000));
        return await this.getPublishResult(publishId, accessToken);
      } else {
        throw new Error(result.errmsg || 'Get publish result failed');
      }
    } catch (error) {
      this.logger.error('Failed to get publish result:', error);
      throw error;
    }
  }

  /**
   * 获取Access Token
   */
  private async getAccessToken(account: PlatformAccount): Promise<string> {
    const cacheKey = `${account.id}`;
    const cached = this.accessTokenCache.get(cacheKey);

    // 检查缓存是否有效（提前5分钟过期）
    if (cached && cached.expiresAt > Date.now() + 5 * 60 * 1000) {
      return cached.token;
    }

    // 从环境变量获取appId和appSecret
    const appId = account.metadata.appId || process.env.WECHAT_APP_ID;
    const appSecret = account.metadata.appSecret || process.env.WECHAT_APP_SECRET;

    if (!appId || !appSecret) {
      throw new Error('WeChat appId or appSecret not configured');
    }

    try {
      const response = await firstValueFrom(
        this.httpService.get(`${this.baseUrl}/token`, {
          params: {
            grant_type: 'client_credential',
            appid: appId,
            secret: appSecret,
          },
        })
      );

      const result = response.data as WechatApiResponse<{ access_token: string; expires_in: number }>;

      if (result.errcode === 0 && result.access_token) {
        // 缓存token
        this.accessTokenCache.set(cacheKey, {
          token: result.access_token,
          expiresAt: Date.now() + result.expires_in * 1000,
        });

        this.logger.log(`Access token refreshed for account ${account.id}`);
        return result.access_token;
      } else {
        throw new Error(result.errmsg || 'Get access token failed');
      }
    } catch (error) {
      this.logger.error('Failed to get access token:', error);
      throw error;
    }
  }

  /**
   * 获取日期字符串
   */
  private getDateString(offsetDays: number = 0): string {
    const date = new Date();
    date.setDate(date.getDate() + offsetDays);
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  /**
   * 计算互动率
   */
  private calculateEngagement(views: number, likes: number, shares: number): number {
    if (views === 0) return 0;
    return ((likes + shares) / views) * 100;
  }
}
