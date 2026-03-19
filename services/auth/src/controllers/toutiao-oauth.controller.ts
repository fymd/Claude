import { Controller, Get, Post, Query, Res, UseGuards } from '@nestjs/common';
import { Response } from 'express';
import { ConfigService } from '@nestjs/config';
import { HttpService } from '@nestjs/axios';
import { firstValueFrom } from 'rxjs';
import { ApiTags, ApiOperation, ApiQuery } from '@nestjs/swagger';
import { AuthService } from '../auth/auth.service';

@ApiTags('Toutiao OAuth')
@Controller('oauth/toutiao')
export class ToutiaoOAuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly configService: ConfigService,
    private readonly httpService: HttpService,
  ) {}

  @Get('authorize')
  @ApiOperation({ summary: '获取头条号授权链接' })
  @ApiQuery({ name: 'redirect_uri', required: false })
  async authorize(
    @Query('redirect_uri') redirectUri?: string,
    @Query('state') state?: string,
  ) {
    const clientId = this.configService.get('TOUTIAO_CLIENT_ID');
    const baseUrl = 'https://open.toutiao.com/auth/authorize';
    const finalRedirectUri = redirectUri || this.configService.get('FRONTEND_URL') + '/auth/callback';

    const params = new URLSearchParams({
      client_id: clientId,
      response_type: 'code',
      redirect_uri: finalRedirectUri,
      scope: 'read write',
      state: state || 'toutiao_oauth_' + Date.now(),
    });

    return {
      success: true,
      data: {
        authorizeUrl: `${baseUrl}?${params.toString()}`,
      },
    };
  }

  @Get('callback')
  @ApiOperation({ summary: '处理头条号授权回调' })
  async callback(
    @Query('code') code: string,
    @Query('state') state: string,
    @Res() res: Response,
  ) {
    try {
      // Exchange code for access token
      const tokenResponse = await this.exchangeCodeForToken(code);

      // Get user info
      const userInfo = await this.getUserInfo(tokenResponse.access_token);

      // TODO: Save or update platform account in database
      // This should integrate with your existing platform account service

      // Redirect to frontend with success
      const frontendUrl = this.configService.get('FRONTEND_URL') || 'http://localhost:3000';
      res.redirect(`${frontendUrl}/auth/success?platform=toutiao&state=${state}`);
    } catch (error) {
      console.error('Toutiao OAuth callback error:', error);
      const frontendUrl = this.configService.get('FRONTEND_URL') || 'http://localhost:3000';
      res.redirect(`${frontendUrl}/auth/error?platform=toutiao&error=${encodeURIComponent(error.message)}`);
    }
  }

  @Post('refresh')
  @ApiOperation({ summary: '刷新头条号访问令牌' })
  async refreshToken(@Body() body: { refresh_token: string }) {
    try {
      const clientId = this.configService.get('TOUTIAO_CLIENT_ID');
      const clientSecret = this.configService.get('TOUTIAO_CLIENT_SECRET');

      const response = await firstValueFrom(
        this.httpService.post('https://open.toutiao.com/oauth/token', {
          grant_type: 'refresh_token',
          refresh_token: body.refresh_token,
          client_id: clientId,
          client_secret: clientSecret,
        })
      );

      return {
        success: true,
        data: response.data,
      };
    } catch (error) {
      return {
        success: false,
        error: error.message,
      };
    }
  }

  @Get('check-token')
  @ApiOperation({ summary: '检查访问令牌有效性' })
  async checkToken(@Query('access_token') accessToken: string) {
    try {
      const userInfo = await this.getUserInfo(accessToken);
      return {
        success: true,
        data: {
          valid: true,
          user: userInfo,
        },
      };
    } catch (error) {
      return {
        success: false,
        data: {
          valid: false,
          error: error.message,
        },
      };
    }
  }

  @Get('access-token')
  @ApiOperation({ summary: '获取应用访问令牌' })
  async getAccessToken() {
    try {
      const clientId = this.configService.get('TOUTIAO_CLIENT_ID');
      const clientSecret = this.configService.get('TOUTIAO_CLIENT_SECRET');

      const response = await firstValueFrom(
        this.httpService.post('https://open.toutiao.com/oauth/token', {
          grant_type: 'client_credential',
          client_id: clientId,
          client_secret: clientSecret,
        })
      );

      return {
        success: true,
        data: response.data,
      };
    } catch (error) {
      return {
        success: false,
        error: error.message,
      };
    }
  }

  private async exchangeCodeForToken(code: string) {
    const clientId = this.configService.get('TOUTIAO_CLIENT_ID');
    const clientSecret = this.configService.get('TOUTIAO_CLIENT_SECRET');
    const redirectUri = this.configService.get('FRONTEND_URL') + '/auth/callback';

    const response = await firstValueFrom(
      this.httpService.post('https://open.toutiao.com/oauth/token', {
        grant_type: 'authorization_code',
        code: code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
      })
    );

    return response.data;
  }

  private async getUserInfo(accessToken: string) {
    const response = await firstValueFrom(
      this.httpService.get('https://open.toutiao.com/api/user/info', {
        headers: {
          'Authorization': `Bearer ${accessToken}`,
        },
      })
    );

    if (response.data.code === 0) {
      return response.data.data;
    } else {
      throw new Error(response.data.message || 'Failed to get user info');
    }
  }
}