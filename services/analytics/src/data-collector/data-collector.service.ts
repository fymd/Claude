import { Injectable, Logger } from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import { firstValueFrom } from 'rxjs';
import { PrismaService } from '../prisma/prisma.service';
import { PlatformType } from '@media-platform/shared';
import * as puppeteer from 'puppeteer';

@Injectable()
export class DataCollectorService {
  private readonly logger = new Logger(DataCollectorService.name);

  constructor(
    private prisma: PrismaService,
    private httpService: HttpService,
  ) {}

  async collectAccountMetrics(account: any): Promise<void> {
    try {
      let metrics;

      switch (account.platformType) {
        case PlatformType.XIAOHONGSHU:
          metrics = await this.collectXiaohongshuMetrics(account);
          break;
        case PlatformType.WECHAT:
          metrics = await this.collectWechatMetrics(account);
          break;
        case PlatformType.DOUYIN:
          metrics = await this.collectDouyinMetrics(account);
          break;
        case PlatformType.KUAISHOU:
          metrics = await this.collectKuaishouMetrics(account);
          break;
        case PlatformType.TOUTIAO:
          metrics = await this.collectToutiaoMetrics(account);
          break;
        default:
          this.logger.warn(`Unsupported platform: ${account.platformType}`);
          return;
      }

      if (metrics) {
        // Save to database
        await this.prisma.platformMetrics.create({
          data: {
            userId: account.userId,
            platformType: account.platformType,
            accountId: account.accountId,
            followers: metrics.followers || 0,
            following: metrics.following || 0,
            posts: metrics.posts || 0,
            totalViews: metrics.totalViews || 0,
            totalLikes: metrics.totalLikes || 0,
            totalComments: metrics.totalComments || 0,
            totalShares: metrics.totalShares || 0,
            avgEngagement: metrics.avgEngagement || 0,
            growthRate: metrics.growthRate || 0,
            collectedAt: new Date(),
          },
        });

        this.logger.log(`Collected metrics for ${account.platformType} account ${account.accountId}`);
      }
    } catch (error) {
      this.logger.error(`Failed to collect metrics for account ${account.id}:`, error);
    }
  }

  async collectContentStatistics(
    platformType: PlatformType,
    postId: string,
    contentId: string
  ): Promise<void> {
    try {
      let statistics;

      switch (platformType) {
        case PlatformType.XIAOHONGSHU:
          statistics = await this.getXiaohongshuStats(postId);
          break;
        case PlatformType.WECHAT:
          statistics = await this.getWechatStats(postId);
          break;
        case PlatformType.DOUYIN:
          statistics = await this.getDouyinStats(postId);
          break;
        case PlatformType.KUAISHOU:
          statistics = await this.getKuaishouStats(postId);
          break;
        case PlatformType.TOUTIAO:
          statistics = await this.getToutiaoStats(postId);
          break;
        default:
          this.logger.warn(`Unsupported platform: ${platformType}`);
          return;
      }

      if (statistics) {
        // Calculate engagement
        const engagement = (statistics.likes + statistics.comments + statistics.shares) / statistics.views * 100;

        // Save to database
        await this.prisma.contentStatistics.create({
          data: {
            contentId,
            platformType,
            platformPostId: postId,
            views: statistics.views,
            likes: statistics.likes,
            comments: statistics.comments,
            shares: statistics.shares,
            saves: statistics.saves || 0,
            followers: statistics.followers || 0,
            engagement,
            reach: statistics.reach || 0,
            impressions: statistics.impressions || 0,
            clickRate: statistics.clickRate || 0,
            revenue: statistics.revenue || 0,
            collectedAt: new Date(),
          },
        });

        this.logger.log(`Collected statistics for ${platformType} post ${postId}`);
      }
    } catch (error) {
      this.logger.error(`Failed to collect statistics for post ${postId}:`, error);
    }
  }

  private async collectXiaohongshuMetrics(account: any): Promise<any> {
    try {
      // Use API or web scraping
      const accessToken = await this.getValidAccessToken(account);

      const response = await firstValueFrom(
        this.httpService.get(
          `https://api.xiaohongshu.com/v2/user/stats`,
          {
            headers: {
              'Authorization': `Bearer ${accessToken}`,
            },
          }
        )
      );

      return response.data.data;
    } catch (error) {
      // Fallback to web scraping
      return this.scrapeXiaohongshuMetrics(account);
    }
  }

  private async scrapeXiaohongshuMetrics(account: any): Promise<any> {
    const browser = await puppeteer.launch({ headless: 'new' });
    const page = await browser.newPage();

    try {
      await page.goto(`https://www.xiaohongshu.com/user/profile/${account.accountId}`);

      // Wait for content to load
      await page.waitForSelector('[data-testid="user-stats"]');

      const metrics = await page.evaluate(() => {
        const statsElements = document.querySelectorAll('[data-testid="user-stats"] span');
        return {
          followers: parseInt(statsElements[0]?.textContent?.replace(/,/g, '') || '0'),
          following: parseInt(statsElements[1]?.textContent?.replace(/,/g, '') || '0'),
          posts: parseInt(statsElements[2]?.textContent?.replace(/,/g, '') || '0'),
        };
      });

      return metrics;
    } finally {
      await browser.close();
    }
  }

  private async getXiaohongshuStats(postId: string): Promise<any> {
    const browser = await puppeteer.launch({ headless: 'new' });
    const page = await browser.newPage();

    try {
      await page.goto(`https://www.xiaohongshu.com/explore/${postId}`);
      await page.waitForSelector('[data-testid="post-stats"]');

      const stats = await page.evaluate(() => {
        const elements = document.querySelectorAll('[data-testid="post-stats"] span');
        return {
          views: parseInt(elements[0]?.textContent?.replace(/,/g, '') || '0'),
          likes: parseInt(elements[1]?.textContent?.replace(/,/g, '') || '0'),
          comments: parseInt(elements[2]?.textContent?.replace(/,/g, '') || '0'),
          shares: parseInt(elements[3]?.textContent?.replace(/,/g, '') || '0'),
        };
      });

      return stats;
    } finally {
      await browser.close();
    }
  }

  private async collectWechatMetrics(account: any): Promise<any> {
    // WeChat API requires special access
    // This is a placeholder implementation
    return {
      followers: 0,
      posts: 0,
      totalViews: 0,
      totalLikes: 0,
      totalComments: 0,
    };
  }

  private async getWechatStats(postId: string): Promise<any> {
    // WeChat analytics require special access
    return {
      views: 0,
      likes: 0,
      comments: 0,
      shares: 0,
    };
  }

  private async collectDouyinMetrics(account: any): Promise<any> {
    try {
      const accessToken = await this.getValidAccessToken(account);

      const response = await firstValueFrom(
        this.httpService.get(
          `https://open.douyin.com/v1.5/user/data/`,
          {
            headers: {
              'access-token': accessToken,
            },
            params: {
              open_id: account.accountId,
            },
          }
        )
      );

      const result = response.data;

      if (result.error_code === 0 && result.data) {
        return {
          followers: result.data.follower_count || 0,
          following: result.data.following_count || 0,
          posts: result.data.data?.statistics?.aweme_count || 0,
          totalViews: 0,
          totalLikes: result.data.favoriting_count || 0,
          totalComments: 0,
          totalShares: 0,
          avgEngagement: 0,
          growthRate: 0,
        };
      } else {
        throw new Error(result.description || 'Get Douyin metrics failed');
      }
    } catch (error) {
      this.logger.error('Failed to collect Douyin metrics via API, attempting scraping:', error);
      return this.scrapeDouyinMetrics(account);
    }
  }

  private async scrapeDouyinMetrics(account: any): Promise<any> {
    const browser = await puppeteer.launch({ headless: 'new' });
    const page = await browser.newPage();

    try {
      await page.goto(`https://www.douyin.com/user/${account.accountId}`);
      await page.waitForSelector('[data-e2e="user-stats"]');

      const metrics = await page.evaluate(() => {
        const elements = document.querySelectorAll('[data-e2e="user-stats"] span');
        return {
          followers: parseInt(elements[0]?.textContent?.replace(/,/g, '') || '0'),
          following: parseInt(elements[1]?.textContent?.replace(/,/g, '') || '0'),
          posts: parseInt(elements[2]?.textContent?.replace(/,/g, '') || '0'),
        };
      });

      return metrics;
    } finally {
      await browser.close();
    }
  }

  private async getDouyinStats(postId: string): Promise<any> {
    try {
      // First try to get the account to get access token
      const contentRecord = await this.prisma.content.findFirst({
        where: {
          publishedPosts: {
            some: {
              platformPostId: postId,
              platformType: PlatformType.DOUYIN,
            },
          },
        },
        include: {
          account: true,
        },
      });

      if (contentRecord?.account) {
        const accessToken = await this.getValidAccessToken(contentRecord.account);

        const response = await firstValueFrom(
          this.httpService.get(
            `https://open.douyin.com/v1.5/video/data/`,
            {
              headers: {
                'access-token': accessToken,
              },
              params: {
                item_ids: postId,
              },
            }
          )
        );

        const result = response.data;

        if (result.error_code === 0 && result.data && result.data.length > 0) {
          const videoStats = result.data[0].statistics;
          return {
            views: videoStats.play_count || 0,
            likes: videoStats.digg_count || 0,
            comments: videoStats.comment_count || 0,
            shares: videoStats.share_count || 0,
            saves: 0,
            followers: 0,
            reach: 0,
            impressions: 0,
            clickRate: 0,
            revenue: 0,
          };
        }
      }
    } catch (error) {
      this.logger.error('Failed to get Douyin stats via API, attempting scraping:', error);
    }

    // Fallback to scraping
    const browser = await puppeteer.launch({ headless: 'new' });
    const page = await browser.newPage();

    try {
      await page.goto(`https://www.douyin.com/video/${postId}`);
      await page.waitForSelector('[data-e2e="video-stats"]', { timeout: 10000 });

      const stats = await page.evaluate(() => {
        const elements = document.querySelectorAll('[data-e2e="video-stats"] span');
        return {
          views: parseInt(elements[0]?.textContent?.replace(/,/g, '') || '0'),
          likes: parseInt(elements[1]?.textContent?.replace(/,/g, '') || '0'),
          comments: parseInt(elements[2]?.textContent?.replace(/,/g, '') || '0'),
          shares: parseInt(elements[3]?.textContent?.replace(/,/g, '') || '0'),
          saves: 0,
          followers: 0,
          reach: 0,
          impressions: 0,
          clickRate: 0,
          revenue: 0,
        };
      });

      return stats;
    } finally {
      await browser.close();
    }
  }

  private async collectKuaishouMetrics(account: any): Promise<any> {
    // Similar to Douyin implementation
    return {
      followers: 0,
      posts: 0,
      totalViews: 0,
      totalLikes: 0,
    };
  }

  private async getKuaishouStats(postId: string): Promise<any> {
    // Similar to Douyin implementation
    return {
      views: 0,
      likes: 0,
      comments: 0,
      shares: 0,
    };
  }

  private async collectToutiaoMetrics(account: any): Promise<any> {
    // Toutiao API implementation
    return {
      followers: 0,
      posts: 0,
      totalViews: 0,
      totalLikes: 0,
    };
  }

  private async getToutiaoStats(postId: string): Promise<any> {
    // Toutiao statistics implementation
    return {
      views: 0,
      likes: 0,
      comments: 0,
      shares: 0,
    };
  }

  private async getValidAccessToken(account: any): Promise<string> {
    // Check if token is expired
    if (account.tokenExpiresAt && account.tokenExpiresAt < new Date()) {
      // Refresh token logic would go here
      throw new Error('Token expired, refresh required');
    }

    return account.accessToken;
  }
}