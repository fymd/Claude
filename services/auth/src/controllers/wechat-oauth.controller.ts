import {
  Controller,
  Get,
  Query,
  Post,
  Body,
  Req,
  Res,
  UseGuards,
  Logger,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { HttpService } from '@nestjs/axios';
import { firstValueFrom } from 'rxjs';
import { PrismaService } from '../prisma/prisma.service';
import * as crypto from 'crypto';

/**
 * 微信OAuth配置
 */
interface WechatOAuthConfig {
  appId: string;
  appSecret: string;
  redirectUri: string;
  scope?: string;
  state?: string;
}

/**
 * 微信用户信息
 */
interface WechatUserInfo {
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
 * 微信Access Token响应
 */
interface WechatAccessTokenResponse {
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
interface WechatRefreshTokenResponse {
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
interface WechatUserInfoResponse extends WechatUserInfo {
  errcode?: number;
  errmsg?: string;
}

@Controller('oauth/wechat')
export class WechatOAuthController {
  private readonly logger = new Logger(WechatOAuthController.name);
  private readonly baseUrl = 'https://api.weixin.qq.com';

  constructor(
    private prisma: PrismaService,
    private httpService: HttpService,
    private jwtService: JwtService,
    private configService: ConfigService,
  ) {}

  /**
   * 生成微信授权URL
   */
  @Get('authorize')
  async getAuthorizeUrl(
    @Query('redirect_uri') redirectUri?: string,
    @Query('scope') scope: string = 'snsapi_userinfo',
    @Query('state') state?: string,
  ) {
    const config = this.getWechatConfig();

    const finalRedirectUri = redirectUri || config.redirectUri;
    const finalState = state || this.generateState();

    const authorizeUrl = `https://open.weixin.qq.com/connect/oauth2/authorize?appid=${config.appId}&redirect_uri=${encodeURIComponent(finalRedirectUri)}&response_type=code&scope=${scope}&state=${finalState}#wechat_redirect`;

    return {
      url: authorizeUrl,
      state: finalState,
    };
  }

  /**
   * 处理微信OAuth回调
   */
  @Get('callback')
  async handleCallback(
    @Query('code') code: string,
    @Query('state') state?: string,
    @Res() res: Response,
  ) {
    try {
      if (!code) {
        throw new HttpException('Missing authorization code', HttpStatus.BAD_REQUEST);
      }

      // 获取access token
      const tokenResponse = await this.getAccessToken(code);

      // 获取用户信息
      const userInfo = await this.getUserInfo(tokenResponse.access_token, tokenResponse.openid);

      // 查找或创建用户
      const user = await this.findOrCreateUser(userInfo, tokenResponse);

      // 生成JWT token
      const jwtToken = this.generateJwtToken(user);

      // 重定向到前端并携带token
      const frontendUrl = this.configService.get('FRONTEND_URL', 'http://localhost:3000');
      const redirectUrl = `${frontendUrl}/auth/callback?token=${jwtToken}&platform=wechat`;

      this.logger.log(`WeChat OAuth callback processed for user: ${user.id}`);

      res.redirect(redirectUrl);
    } catch (error) {
      this.logger.error('WeChat OAuth callback failed:', error);

      const frontendUrl = this.configService.get('FRONTEND_URL', 'http://localhost:3000');
      const redirectUrl = `${frontendUrl}/auth/callback?error=${encodeURIComponent(error.message || 'OAuth failed')}`;

      res.redirect(redirectUrl);
    }
  }

  /**
   * 微信公众号服务器配置验证
   */
  @Get('webhook/verify')
  async verifyWebhook(
    @Query('signature') signature: string,
    @Query('timestamp') timestamp: string,
    @Query('nonce') nonce: string,
    @Query('echostr') echostr: string,
    @Res() res: Response,
  ) {
    const token = this.configService.get('WECHAT_TOKEN', 'media-platform-token');

    // 验证签名
    const isValid = this.verifySignature(signature, timestamp, nonce, token);

    if (isValid) {
      this.logger.log('WeChat webhook verification passed');
      return res.send(echostr);
    } else {
      this.logger.warn('WeChat webhook verification failed');
      return res.status(HttpStatus.FORBIDDEN).send('Verification failed');
    }
  }

  /**
   * 处理微信消息推送
   */
  @Post('webhook')
  async handleWebhook(@Body() body: any, @Req() req: Request) {
    try {
      const signature = req.query.signature as string;
      const timestamp = req.query.timestamp as string;
      const nonce = req.query.nonce as string;
      const token = this.configService.get('WECHAT_TOKEN', 'media-platform-token');

      // 验证签名
      if (!this.verifySignature(signature, timestamp, nonce, token)) {
        throw new HttpException('Invalid signature', HttpStatus.FORBIDDEN);
      }

      // 解析XML消息
      const xml2js = require('xml2js');
      const result = await xml2js.parseStringPromise(body, { explicitArray: false });
      const message = result.xml;

      this.logger.log(`Received WeChat message: ${message.MsgType} from ${message.FromUserName}`);

      // 处理不同类型的消息
      let replyXml = '';
      switch (message.MsgType) {
        case 'text':
          replyXml = await this.handleTextMessage(message);
          break;
        case 'image':
          replyXml = await this.handleImageMessage(message);
          break;
        case 'voice':
          replyXml = await this.handleVoiceMessage(message);
          break;
        case 'video':
          replyXml = await this.handleVideoMessage(message);
          break;
        case 'event':
          replyXml = await this.handleEventMessage(message);
          break;
        default:
          this.logger.log(`Unhandled message type: ${message.MsgType}`);
          return ''; // 返回空字符串表示不回复
      }

      return replyXml || '';
    } catch (error) {
      this.logger.error('Failed to handle WeChat webhook:', error);
      throw new HttpException('Webhook processing failed', HttpStatus.INTERNAL_SERVER_ERROR);
    }
  }

  /**
   * 刷新Access Token
   */
  @Post('refresh')
  async refreshToken(@Body('refresh_token') refreshToken: string) {
    try {
      const config = this.getWechatConfig();

      const response = await firstValueFrom(
        this.httpService.get(`${this.baseUrl}/sns/oauth2/refresh_token`, {
          params: {
            appid: config.appId,
            grant_type: 'refresh_token',
            refresh_token: refreshToken,
          },
        })
      );

      const result = response.data as WechatRefreshTokenResponse;

      if (result.errcode && result.errcode !== 0) {
        throw new HttpException(result.errmsg || 'Refresh token failed', HttpStatus.BAD_REQUEST);
      }

      return {
        access_token: result.access_token,
        expires_in: result.expires_in,
        refresh_token: result.refresh_token,
      };
    } catch (error) {
      this.logger.error('Failed to refresh WeChat token:', error);
      throw new HttpException('Failed to refresh token', HttpStatus.INTERNAL_SERVER_ERROR);
    }
  }

  /**
   * 检查Access Token是否有效
   */
  @Get('check-token')
  async checkToken(@Query('access_token') accessToken: string, @Query('openid') openid: string) {
    try {
      const response = await firstValueFrom(
        this.httpService.get(`${this.baseUrl}/sns/auth`, {
          params: {
            access_token: accessToken,
            openid: openid,
          },
        })
      );

      const result = response.data as { errcode: number; errmsg: string };

      return {
        valid: result.errcode === 0,
        message: result.errcode === 0 ? 'Token is valid' : result.errmsg,
      };
    } catch (error) {
      this.logger.error('Failed to check WeChat token:', error);
      throw new HttpException('Failed to check token', HttpStatus.INTERNAL_SERVER_ERROR);
    }
  }

  /**
   * 获取微信Access Token（用于公众号API调用）
   */
  @Get('access-token')
  async getApiAccessToken() {
    try {
      const config = this.getWechatConfig();

      // 从缓存获取（这里使用内存缓存，生产环境应使用Redis）
      const cachedToken = await this.getCachedAccessToken();
      if (cachedToken && cachedToken.expiresAt > Date.now() + 5 * 60 * 1000) {
        return {
          access_token: cachedToken.token,
          expires_in: Math.floor((cachedToken.expiresAt - Date.now()) / 1000),
        };
      }

      const response = await firstValueFrom(
        this.httpService.get(`${this.baseUrl}/cgi-bin/token`, {
          params: {
            grant_type: 'client_credential',
            appid: config.appId,
            secret: config.appSecret,
          },
        })
      );

      const result = response.data as { access_token: string; expires_in: number; errcode: number; errmsg: string };

      if (result.errcode && result.errcode !== 0) {
        throw new HttpException(result.errmsg || 'Get access token failed', HttpStatus.BAD_REQUEST);
      }

      // 缓存token
      await this.cacheAccessToken(result.access_token, result.expires_in);

      return {
        access_token: result.access_token,
        expires_in: result.expires_in,
      };
    } catch (error) {
      this.logger.error('Failed to get WeChat API access token:', error);
      throw new HttpException('Failed to get access token', HttpStatus.INTERNAL_SERVER_ERROR);
    }
  }

  /**
   * 获取用户授权的Access Token
   */
  private async getAccessToken(code: string): Promise<WechatAccessTokenResponse> {
    const config = this.getWechatConfig();

    const response = await firstValueFrom(
      this.httpService.get(`${this.baseUrl}/sns/oauth2/access_token`, {
        params: {
          appid: config.appId,
          secret: config.appSecret,
          code: code,
          grant_type: 'authorization_code',
        },
      })
    );

    const result = response.data as WechatAccessTokenResponse;

    if (result.errcode && result.errcode !== 0) {
      throw new HttpException(result.errmsg || 'Get access token failed', HttpStatus.BAD_REQUEST);
    }

    return result;
  }

  /**
   * 获取用户信息
   */
  private async getUserInfo(accessToken: string, openid: string): Promise<WechatUserInfo> {
    const response = await firstValueFrom(
      this.httpService.get(`${this.baseUrl}/sns/userinfo`, {
        params: {
          access_token: accessToken,
          openid: openid,
          lang: 'zh_CN',
        },
      })
    );

    const result = response.data as WechatUserInfoResponse;

    if (result.errcode && result.errcode !== 0) {
      throw new HttpException(result.errmsg || 'Get user info failed', HttpStatus.BAD_REQUEST);
    }

    return result;
  }

  /**
   * 查找或创建用户
   */
  private async findOrCreateUser(
    userInfo: WechatUserInfo,
    tokenResponse: WechatAccessTokenResponse,
  ): Promise<any> {
    // 查找现有用户
    let user = await this.prisma.user.findFirst({
      where: {
        platformAccounts: {
          some: {
            accountId: userInfo.openid,
            platformType: 'WECHAT',
          },
        },
      },
      include: { team: true },
    });

    if (user) {
      // 更新微信账号信息
      await this.prisma.platformAccount.updateMany({
        where: {
          accountId: userInfo.openid,
          platformType: 'WECHAT',
        },
        data: {
          accessToken: tokenResponse.access_token,
          refreshToken: tokenResponse.refresh_token,
          tokenExpiresAt: new Date(Date.now() + tokenResponse.expires_in * 1000),
          accountName: userInfo.nickname,
          avatar: userInfo.headimgurl,
          metadata: {
            unionid: userInfo.unionid,
            openid: userInfo.openid,
            city: userInfo.city,
            province: userInfo.province,
            country: userInfo.country,
            sex: userInfo.sex,
          },
          lastSyncAt: new Date(),
          updatedAt: new Date(),
        },
      });

      return user;
    }

    // 创建新用户
    user = await this.prisma.user.create({
      data: {
        email: `wechat_${userInfo.openid}@temp.com`,
        username: `wx_${userInfo.openid.substring(0, 8)}`,
        displayName: userInfo.nickname || 'WeChat User',
        password: crypto.randomBytes(32).toString('hex'),
        role: 'MEMBER',
        status: 'ACTIVE',
        teamId: 'default-team',
      },
      include: { team: true },
    });

    // 创建微信平台账号
    await this.prisma.platformAccount.create({
      data: {
        userId: user.id,
        platformId: 'WECHAT_PLATFORM',
        platformType: 'WECHAT',
        accountId: userInfo.openid,
        accountName: userInfo.nickname || 'WeChat Account',
        avatar: userInfo.headimgurl,
        status: 'ACTIVE',
        accessToken: tokenResponse.access_token,
        refreshToken: tokenResponse.refresh_token,
        tokenExpiresAt: new Date(Date.now() + tokenResponse.expires_in * 1000),
        metadata: {
          unionid: userInfo.unionid,
          openid: userInfo.openid,
          city: userInfo.city,
          province: userInfo.province,
          country: userInfo.country,
          sex: userInfo.sex,
          appId: this.getWechatConfig().appId,
        },
        lastSyncAt: new Date(),
      },
    });

    return user;
  }

  /**
   * 生成JWT Token
   */
  private generateJwtToken(user: any): string {
    const payload = {
      sub: user.id,
      email: user.email,
      role: user.role,
      teamId: user.teamId,
      platform: 'wechat',
      iat: Math.floor(Date.now() / 1000),
      exp: Math.floor(Date.now() / 1000) + 3600 * 24, // 24 hours
    };

    return this.jwtService.sign(payload);
  }

  /**
   * 处理文本消息
   */
  private async handleTextMessage(message: any): Promise<string> {
    const content = message.Content;

    // 简单的关键词匹配
    const keywords = await this.getAutoReplyRules();

    for (const rule of keywords) {
      if (this.matchKeyword(content, rule.keyword, rule.match_type)) {
        return this.generateReplyXml(
          message.FromUserName,
          message.ToUserName,
          rule.content,
          rule.msg_type,
        );
      }
    }

    // 默认回复
    return this.generateReplyXml(
      message.FromUserName,
      message.ToUserName,
      '感谢您的关注！我们会尽快回复您的消息。',
      'text',
    );
  }

  /**
   * 处理图片消息
   */
  private async handleImageMessage(message: any): Promise<string> {
    return this.generateReplyXml(
      message.FromUserName,
      message.ToUserName,
      '感谢您发送的图片！',
      'text',
    );
  }

  /**
   * 处理语音消息
   */
  private async handleVoiceMessage(message: any): Promise<string> {
    return this.generateReplyXml(
      message.FromUserName,
      message.ToUserName,
      '感谢您发送的语音！',
      'text',
    );
  }

  /**
   * 处理视频消息
   */
  private async handleVideoMessage(message: any): Promise<string> {
    return this.generateReplyXml(
      message.FromUserName,
      message.ToUserName,
      '感谢您发送的视频！',
      'text',
    );
  }

  /**
   * 处理事件消息
   */
  private async handleEventMessage(message: any): Promise<string> {
    const event = message.Event;

    switch (event) {
      case 'subscribe':
        return this.generateReplyXml(
          message.FromUserName,
          message.ToUserName,
          '欢迎关注我们的公众号！',
          'text',
        );
      case 'unsubscribe':
        this.logger.log(`User ${message.FromUserName} unsubscribed`);
        return '';
      case 'CLICK':
        // 处理菜单点击事件
        return '';
      case 'VIEW':
        // 处理菜单跳转事件
        return '';
      default:
        return '';
    }
  }

  /**
   * 获取自动回复规则
   */
  private async getAutoReplyRules(): Promise<any[]> {
    // 从数据库获取自动回复规则
    // 这里返回默认规则
    return [
      {
        keyword: '你好',
        match_type: 'equal',
        msg_type: 'text',
        content: '你好！很高兴为您服务！',
      },
      {
        keyword: '帮助',
        match_type: 'equal',
        msg_type: 'text',
        content: '您好，您可以发送关键词获取相关信息。',
      },
    ];
  }

  /**
   * 关键词匹配
   */
  private matchKeyword(content: string, keyword: string, matchType: string = 'contain'): boolean {
    switch (matchType) {
      case 'equal':
        return content === keyword;
      case 'contain':
        return content.includes(keyword);
      case 'regex':
        return new RegExp(keyword).test(content);
      default:
        return content.includes(keyword);
    }
  }

  /**
   * 生成回复XML
   */
  private generateReplyXml(
    toUser: string,
    fromUser: string,
    content: string,
    type: string = 'text',
  ): string {
    let xml = `<xml>
<ToUserName><![CDATA[${toUser}]]></ToUserName>
<FromUserName><![CDATA[${fromUser}]]></FromUserName>
<CreateTime>${Math.floor(Date.now() / 1000)}</CreateTime>
<MsgType><![CDATA[${type}]]></MsgType>`;

    if (type === 'text') {
      xml += `<Content><![CDATA[${content}]]></Content>`;
    } else if (['image', 'voice', 'video'].includes(type)) {
      xml += `<MediaId><![CDATA[${content}]]></MediaId>`;
    }

    xml += '</xml>';
    return xml;
  }

  /**
   * 验证微信签名
   */
  private verifySignature(signature: string, timestamp: string, nonce: string, token: string): boolean {
    const arr = [token, timestamp, nonce].sort();
    const str = arr.join('');
    const sha1 = crypto.createHash('sha1').update(str).digest('hex');
    return sha1 === signature;
  }

  /**
   * 生成随机state
   */
  private generateState(): string {
    return crypto.randomBytes(16).toString('hex');
  }

  /**
   * 获取微信配置
   */
  private getWechatConfig(): WechatOAuthConfig {
    return {
      appId: this.configService.get('WECHAT_APP_ID', ''),
      appSecret: this.configService.get('WECHAT_APP_SECRET', ''),
      redirectUri: this.configService.get(
        'WECHAT_REDIRECT_URI',
        'http://localhost:3001/oauth/wechat/callback',
      ),
      scope: this.configService.get('WECHAT_SCOPE', 'snsapi_userinfo'),
    };
  }

  /**
   * 缓存Access Token（内存缓存，生产环境应使用Redis）
   */
  private accessTokenCache: { token: string; expiresAt: number } | null = null;

  private async getCachedAccessToken() {
    return this.accessTokenCache;
  }

  private async cacheAccessToken(token: string, expiresIn: number) {
    this.accessTokenCache = {
      token,
      expiresAt: Date.now() + expiresIn * 1000,
    };
  }
}
