import {
  Controller,
  Get,
  Query,
  Post,
  Body,
  Res,
  Logger,
  HttpException,
  HttpStatus,
  UseGuards,
} from '@nestjs/common';
import { Response } from 'express';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { HttpService } from '@nestjs/axios';
import { firstValueFrom } from 'rxjs';
import { PrismaService } from '../prisma/prisma.service';
import * as crypto from 'crypto';

/**
 * 抖音OAuth配置
 */
interface DouyinOAuthConfig {
  appKey: string;
  appSecret: string;
  redirectUri: string;
  scopes: string[];
}

/**
 * 抖音用户信息
 */
interface DouyinUserInfo {
  open_id: string;
  union_id?: string;
  nickname: string;
  avatar: string;
  gender: number;
  country: string;
  province: string;
  city: string;
}

/**
 * 抖音Access Token响应
 */
interface DouyinTokenResponse {
  access_token: string;
  expires_in: number;
  refresh_token: string;
  refresh_expires_in: number;
  scope: string;
  token_type: string;
  open_id: string;
}

/**
 * 抖音API响应
 */
interface DouyinApiResponse<T = any> {
  data?: T;
  error_code?: number;
  description?: string;
}

/**
 * 抖音视频数据
 */
interface DouyinVideoData {
  item_id: string;
  video: {
    play_addr: {
        url_list: string[];
    };
  };
  desc: string;
  statistics: {
    digg_count: number;
    comment_count: number;
    share_count: number;
    play_count: number;
  };
}

/**
 * 抖音用户统计数据
 */
interface DouyinUserStats {
  data: {
    statistics: {
      aweme_count: number;
    };
    follower_count: number;
    following_count: number;
    favoriting_count: number;
  };
}

@Controller('oauth/douyin')
export class DouyinOAuthController {
  private readonly logger = new Logger(DouyinOAuthController.name);
  private readonly baseUrl = 'https://open.douyin.com';

  constructor(
    private prisma: PrismaService,
    private httpService: HttpService,
    private jwtService: JwtService,
    private configService: ConfigService,
  ) {}

  /**
   * 生成抖音授权URL
   */
  @Get('authorize')
  async getAuthorizeUrl(
    @Query('redirect_uri') redirectUri?: string,
    @Query('scope') scope: string = 'user.info,video.create',
    @Query('state') state?: string,
  ) {
    const config = this.getDouyinConfig();

    const finalRedirectUri = redirectUri || config.redirectUri;
    const finalState = state || this.generateState();
    const finalScope = scope || config.scopes.join(',');

    const authorizeUrl = `https://open.douyin.com/platform/oauth/connect/?client_key=${config.appKey}&redirect_uri=${encodeURIComponent(finalRedirectUri)}&response_type=code&scope=${encodeURIComponent(finalScope)}&state=${finalState}`;

    return {
      url: authorizeUrl,
      state: finalState,
      scopes: config.scopes,
    };
  }

  /**
   * 处理抖音OAuth回调
   */
  @Get('callback')
  async handleCallback(
    @Query('code') code: string,
    @Query('state') state?: string,
    @Query('error_code') errorCode?: string,
    @Query('description') errorDescription?: string,
    @Res() res: Response,
  ) {
    try {
      // 检查是否有错误
      if (errorCode) {
        throw new HttpException(
          errorDescription || 'Douyin OAuth failed',
          HttpStatus.BAD_REQUEST
        );
      }

      if (!code) {
        throw new HttpException('Missing authorization code', HttpStatus.BAD_REQUEST);
      }

      this.logger.log(`Douyin OAuth callback received with state: ${state}`);

      // 获取access token
      const tokenResponse = await this.getAccessToken(code);

      // 获取用户信息
      const userInfo = await this.getUserInfo(tokenResponse.open_id, tokenResponse.access_token);

      // 查找或创建用户
      const user = await this.findOrCreateUser(userInfo, tokenResponse);

      // 生成JWT token
      const jwtToken = this.generateJwtToken(user);

      // 重定向到前端并携带token
      const frontendUrl = this.configService.get('FRONTEND_URL', 'http://localhost:3000');
      const redirectUrl = `${frontendUrl}/auth/callback?token=${jwtToken}&platform=douyin`;

      this.logger.log(`Douyin OAuth callback processed for user: ${user.id}`);

      res.redirect(redirectUrl);
    } catch (error) {
      this.logger.error('Douyin OAuth callback failed:', error);

      const frontendUrl = this.configService.get('FRONTEND_URL', 'http://localhost:3000');
      const redirectUrl = `${frontendUrl}/auth/callback?error=${encodeURIComponent(error.message || 'OAuth failed')}`;

      res.redirect(redirectUrl);
    }
  }

  /**
   * 刷新Access Token
   */
  @Post('refresh')
  async refreshToken(@Body('refresh_token') refreshToken: string) {
    try {
      const config = this.getDouyinConfig();

      const response = await firstValueFrom(
        this.httpService.post(
          `${this.baseUrl}/oauth/refresh_token/`,
          {
            app_key: config.appKey,
            app_secret: config.appSecret,
            grant_type: 'refresh_token',
            refresh_token: refreshToken,
          }
        )
      );

      const result = response.data as DouyinApiResponse<DouyinTokenResponse>;

      if (result.error_code !== 0 || !result.data) {
        throw new HttpException(
          result.description || 'Refresh token failed',
          HttpStatus.BAD_REQUEST
        );
      }

      const { access_token, expires_in, refresh_token: newRefreshToken, open_id } = result.data;

      // 更新数据库中的token
      if (open_id) {
        await this.prisma.platformAccount.updateMany({
          where: {
            accountId: open_id,
            platformType: 'DOUYIN',
          },
          data: {
            accessToken: access_token,
            refreshToken: newRefreshToken,
            tokenExpiresAt: new Date(Date.now() + expires_in * 1000),
            lastSyncAt: new Date(),
            updatedAt: new Date(),
          },
        });
      }

      return {
        access_token,
        expires_in,
        refresh_token: newRefreshToken,
      };
    } catch (error) {
      this.logger.error('Failed to refresh Douyin token:', error);
      throw new HttpException(
        'Failed to refresh token',
        HttpStatus.INTERNAL_SERVER_ERROR
      );
    }
  }

  /**
   * 检查Access Token是否有效
   */
  @Get('check-token')
  async checkToken(
    @Query('access_token') accessToken: string,
    @Query('open_id') openId: string,
  ) {
    try {
      const userInfo = await this.getUserInfo(openId, accessToken);

      return {
        valid: true,
        message: 'Token is valid',
        user: {
          open_id: userInfo.open_id,
          nickname: userInfo.nickname,
          avatar: userInfo.avatar,
        },
      };
    } catch (error) {
      this.logger.error('Failed to check Douyin token:', error);
      return {
        valid: false,
        message: error.message || 'Token validation failed',
      };
    }
  }

  /**
   * 获取用户信息
   */
  @Get('user-info')
  async getUserInfoByAccessToken(
    @Query('access_token') accessToken: string,
    @Query('open_id') openId: string,
  ) {
    try {
      const userInfo = await this.getUserInfo(openId, accessToken);
      return userInfo;
    } catch (error) {
      this.logger.error('Failed to get Douyin user info:', error);
      throw new HttpException(
        'Failed to get user info',
        HttpStatus.INTERNAL_SERVER_ERROR
      );
    }
  }

  /**
   * 获取用户统计数据
   */
  @Get('user-stats')
  async getUserStats(
    @Query('access_token') accessToken: string,
    @Query('open_id') openId: string,
  ) {
    try {
      const response = await firstValueFrom(
        this.httpService.get(
          `${this.baseUrl}/v1.5/user/data/`,
          {
            headers: {
              'access-token': accessToken,
            },
            params: {
              open_id: openId,
            },
          }
        )
      );

      const result = response.data as DouyinApiResponse<DouyinUserStats>;

      if (result.error_code !== 0 || !result.data) {
        throw new HttpException(
          result.description || 'Get user stats failed',
          HttpStatus.BAD_REQUEST
        );
      }

      return {
        followers: result.data.follower_count || 0,
        following: result.data.following_count || 0,
        posts: result.data.data?.statistics?.aweme_count || 0,
        totalLikes: result.data.favoriting_count || 0,
      };
    } catch (error) {
      this.logger.error('Failed to get Douyin user stats:', error);
      throw new HttpException(
        'Failed to get user stats',
        HttpStatus.INTERNAL_SERVER_ERROR
      );
    }
  }

  /**
   * 获取视频统计数据
   */
  @Get('video-stats')
  async getVideoStats(
    @Query('access_token') accessToken: string,
    @Query('item_id') itemId: string,
  ) {
    try {
      const response = await firstValueFrom(
        this.httpService.get(
          `${this.baseUrl}/v1.5/video/data/`,
          {
            headers: {
              'access-token': accessToken,
            },
            params: {
              item_ids: itemId,
            },
          }
        )
      );

      const result = response.data as DouyinApiResponse<DouyinVideoData[]>;

      if (result.error_code !== 0 || !result.data || result.data.length === 0) {
        throw new HttpException(
          result.description || 'Get video stats failed',
          HttpStatus.BAD_REQUEST
        );
      }

      const videoData = result.data[0];
      return {
        item_id: videoData.item_id,
        description: videoData.desc,
        video_url: videoData.video?.play_addr?.url_list?.[0],
        statistics: {
          views: videoData.statistics.play_count || 0,
          likes: videoData.statistics.digg_count || 0,
          comments: videoData.statistics.comment_count || 0,
          shares: videoData.statistics.share_count || 0,
        },
      };
    } catch (error) {
      this.logger.error('Failed to get Douyin video stats:', error);
      throw new HttpException(
        'Failed to get video stats',
        HttpStatus.INTERNAL_SERVER_ERROR
      );
    }
  }

  /**
   * 获取抖音Access Token
   */
  private async getAccessToken(code: string): Promise<DouyinTokenResponse> {
    const config = this.getDouyinConfig();

    const response = await firstValueFrom(
      this.httpService.post(
        `${this.baseUrl}/oauth/access_token/`,
        {
          client_key: config.appKey,
          client_secret: config.appSecret,
          code: code,
          grant_type: 'authorization_code',
        }
      )
    );

    const result = response.data as DouyinApiResponse<DouyinTokenResponse>;

    if (result.error_code !== 0 || !result.data) {
      throw new HttpException(
        result.description || 'Get access token failed',
        HttpStatus.BAD_REQUEST
      );
    }

    return result.data;
  }

  /**
   * 获取用户信息
   */
  private async getUserInfo(openId: string, accessToken: string): Promise<DouyinUserInfo> {
    const response = await firstValueFrom(
      this.httpService.get(
        `${this.baseUrl}/v1.5/user/info/`,
        {
          headers: {
            'access-token': accessToken,
          },
          params: {
            open_id: openId,
          },
        }
      )
    );

    const result = response.data as DouyinApiResponse<DouyinUserInfo>;

    if (result.error_code !== 0 || !result.data) {
      throw new HttpException(
        result.description || 'Get user info failed',
        HttpStatus.BAD_REQUEST
      );
    }

    return result.data;
  }

  /**
   * 查找或创建用户
   */
  private async findOrCreateUser(
    userInfo: DouyinUserInfo,
    tokenResponse: DouyinTokenResponse,
  ): Promise<any> {
    // 查找现有用户
    let user = await this.prisma.user.findFirst({
      where: {
        platformAccounts: {
          some: {
            accountId: userInfo.open_id,
            platformType: 'DOUYIN',
          },
        },
      },
      include: { team: true },
    });

    if (user) {
      // 更新抖音账号信息
      await this.prisma.platformAccount.updateMany({
        where: {
          accountId: userInfo.open_id,
          platformType: 'DOUYIN',
        },
        data: {
          accessToken: tokenResponse.access_token,
          refreshToken: tokenResponse.refresh_token,
          tokenExpiresAt: new Date(Date.now() + tokenResponse.expires_in * 1000),
          accountName: userInfo.nickname,
          avatar: userInfo.avatar,
          metadata: {
            unionId: userInfo.union_id,
            openId: userInfo.open_id,
            gender: userInfo.gender,
            city: userInfo.city,
            province: userInfo.province,
            country: userInfo.country,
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
        email: `douyin_${userInfo.open_id}@temp.com`,
        username: `dy_${userInfo.open_id.substring(0, 8)}`,
        displayName: userInfo.nickname || 'Douyin User',
        password: crypto.randomBytes(32).toString('hex'),
        role: 'MEMBER',
        status: 'ACTIVE',
        teamId: 'default-team',
      },
      include: { team: true },
    });

    // 创建抖音平台账号
    await this.prisma.platformAccount.create({
      data: {
        userId: user.id,
        platformId: 'DOUYIN_PLATFORM',
        platformType: 'DOUYIN',
        accountId: userInfo.open_id,
        accountName: userInfo.nickname || 'Douyin Account',
        avatar: userInfo.avatar,
        status: 'ACTIVE',
        accessToken: tokenResponse.access_token,
        refreshToken: tokenResponse.refresh_token,
        tokenExpiresAt: new Date(Date.now() + tokenResponse.expires_in * 1000),
        metadata: {
          unionId: userInfo.union_id,
          openId: userInfo.open_id,
          gender: userInfo.gender,
          city: userInfo.city,
          province: userInfo.province,
          country: userInfo.country,
          clientId: this.getDouyinConfig().appKey,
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
      platform: 'douyin',
      iat: Math.floor(Date.now() / 1000),
      exp: Math.floor(Date.now() / 1000) + 3600 * 24, // 24 hours
    };

    return this.jwtService.sign(payload);
  }

  /**
   * 生成随机state
   */
  private generateState(): string {
    return crypto.randomBytes(16).toString('hex');
  }

  /**
   * 获取抖音配置
   */
  private getDouyinConfig(): DouyinOAuthConfig {
    return {
      appKey: this.configService.get('DOUYIN_APP_KEY', ''),
      appSecret: this.configService.get('DOUYIN_APP_SECRET', ''),
      redirectUri: this.configService.get(
        'DOUYIN_REDIRECT_URI',
        'http://localhost:3001/oauth/douyin/callback'
      ),
      scopes: this.configService.get('DOUYIN_SCOPES', 'user.info,video.create').split(','),
    };
  }
}
