import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PrismaService } from '../prisma/prisma.service';
import {
  AnalyticsQuery,
  AnalyticsReport,
  AnalyticsDataPoint,
  AnalyticsSummary,
  TrendAnalysis,
  PlatformType,
} from '@media-platform/shared';
import { DataCollectorService } from './data-collector/data-collector.service';
import { ReportGeneratorService } from './report-generator/report-generator.service';
import { firstValueFrom } from 'rxjs';

@Injectable()
export class AnalyticsService {
  private readonly logger = new Logger(AnalyticsService.name);

  constructor(
    private prisma: PrismaService,
    private configService: ConfigService,
    private dataCollectorService: DataCollectorService,
    private reportGeneratorService: ReportGeneratorService,
  ) {}

  async getContentStatistics(query: AnalyticsQuery): Promise<AnalyticsReport> {
    try {
      // Build where clause
      const where: any = {};

      if (query.contentIds?.length) {
        where.contentId = { in: query.contentIds };
      }

      if (query.platformTypes?.length) {
        where.platformType = { in: query.platformTypes };
      }

      if (query.dateRange) {
        where.collectedAt = {
          gte: query.dateRange.start,
          lte: query.dateRange.end,
        };
      }

      // Fetch statistics
      const statistics = await this.prisma.contentStatistics.findMany({
        where,
        orderBy: { collectedAt: 'desc' },
      });

      // Process and aggregate data
      const dataPoints = this.processStatisticsData(statistics, query);
      const summary = this.generateSummary(dataPoints, query);

      return {
        query,
        data: dataPoints,
        summary,
        generatedAt: new Date(),
      };
    } catch (error) {
      this.logger.error('Get content statistics failed:', error);
      throw error;
    }
  }

  async getPlatformMetrics(
    userId: string,
    platformTypes?: PlatformType[]
  ): Promise<any> {
    try {
      const where: any = {
        userId,
      };

      if (platformTypes?.length) {
        where.platformType = { in: platformTypes };
      }

      const metrics = await this.prisma.platformMetrics.findMany({
        where,
        orderBy: { collectedAt: 'desc' },
      });

      // Group by platform
      const groupedMetrics = metrics.reduce((acc, metric) => {
        if (!acc[metric.platformType]) {
          acc[metric.platformType] = [];
        }
        acc[metric.platformType].push(metric);
        return acc;
      }, {});

      // Calculate growth for each platform
      const result = {};
      for (const [platformType, platformMetrics] of Object.entries(groupedMetrics)) {
        const latest = platformMetrics[0];
        const previous = platformMetrics[1];

        result[platformType] = {
          current: latest,
          growth: previous ? this.calculateGrowth(previous, latest) : null,
        };
      }

      return result;
    } catch (error) {
      this.logger.error('Get platform metrics failed:', error);
      throw error;
    }
  }

  async generateReport(
    userId: string,
    teamId: string,
    type: 'daily' | 'weekly' | 'monthly',
    dateRange: { start: Date; end: Date }
  ): Promise<AnalyticsReport> {
    try {
      // Get user's content statistics
      const userContent = await this.prisma.content.findMany({
        where: {
          authorId: userId,
          teamId,
          status: 'PUBLISHED',
          publishedAt: {
            gte: dateRange.start,
            lte: dateRange.end,
          },
        },
        select: { id: true },
      });

      const contentIds = userContent.map(c => c.id);

      // Build query
      const query: AnalyticsQuery = {
        contentIds,
        dateRange,
        metrics: ['views', 'likes', 'comments', 'shares', 'engagement'],
        aggregation: 'sum',
        groupBy: 'day',
      };

      // Get analytics data
      const analytics = await this.getContentStatistics(query);

      // Generate report
      const report = await this.reportGeneratorService.generateReport(
        type,
        analytics,
        { userId, teamId }
      );

      return report;
    } catch (error) {
      this.logger.error('Generate report failed:', error);
      throw error;
    }
  }

  async getTrendAnalysis(
    contentIds: string[],
    period: 'daily' | 'weekly' | 'monthly',
    days: number = 30
  ): Promise<TrendAnalysis> {
    try {
      const endDate = new Date();
      const startDate = new Date(endDate.getTime() - days * 24 * 60 * 60 * 1000);

      const statistics = await this.prisma.contentStatistics.findMany({
        where: {
          contentId: { in: contentIds },
          collectedAt: {
            gte: startDate,
            lte: endDate,
          },
        },
        orderBy: { collectedAt: 'asc' },
      });

      // Group by date/week/month
      const grouped = this.groupStatisticsByPeriod(statistics, period);

      // Extract dates and metrics
      const dates = Object.keys(grouped).sort();
      const metrics = {
        views: dates.map(d => grouped[d].reduce((sum, s) => sum + s.views, 0)),
        likes: dates.map(d => grouped[d].reduce((sum, s) => sum + s.likes, 0)),
        comments: dates.map(d => grouped[d].reduce((sum, s) => sum + s.comments, 0)),
        shares: dates.map(d => grouped[d].reduce((sum, s) => sum + s.shares, 0)),
      };

      // Calculate trends
      const trends = this.calculateTrends(metrics);

      // Predict next period (simple linear regression)
      const predictions = this.predictNextPeriod(metrics);

      return {
        period,
        metrics,
        dates,
        trends,
        predictions,
      };
    } catch (error) {
      this.logger.error('Get trend analysis failed:', error);
      throw error;
    }
  }

  async getTopPerformingContent(
    teamId: string,
    limit: number = 10,
    metric: keyof ContentStatistics = 'engagement'
  ): Promise<any> {
    try {
      // Get all published content for the team
      const content = await this.prisma.content.findMany({
        where: {
          teamId,
          status: 'PUBLISHED',
        },
        select: { id: true, title: true, type: true, publishedAt: true },
      });

      const contentIds = content.map(c => c.id);

      // Get latest statistics for each content
      const latestStats = await this.prisma.$queryRaw`
        SELECT DISTINCT ON (cs."contentId")
          cs.*
        FROM "ContentStatistics" cs
        WHERE cs."contentId" = ANY(${contentIds})
        ORDER BY cs."contentId", cs."collectedAt" DESC
      `;

      // Sort by metric
      const sorted = latestStats
        .sort((a: any, b: any) => b[metric] - a[metric])
        .slice(0, limit);

      // Join with content details
      const result = sorted.map((stat: any) => {
        const contentDetail = content.find(c => c.id === stat.contentId);
        return {
          ...stat,
          content: contentDetail,
        };
      });

      return result;
    } catch (error) {
      this.logger.error('Get top performing content failed:', error);
      throw error;
    }
  }

  // Cron job to collect platform data
  @Cron(CronExpression.EVERY_HOUR)
  async collectPlatformData() {
    try {
      // Get all active platform accounts
      const accounts = await this.prisma.platformAccount.findMany({
        where: {
          status: 'ACTIVE',
          lastSyncAt: {
            lt: new Date(Date.now() - 60 * 60 * 1000), // 1 hour ago
          },
        },
        include: {
          user: true,
        },
      });

      for (const account of accounts) {
        try {
          // Collect data for each account
          await this.dataCollectorService.collectAccountMetrics(account);

          // Update last sync time
          await this.prisma.platformAccount.update({
            where: { id: account.id },
            data: { lastSyncAt: new Date() },
          });
        } catch (error) {
          this.logger.error(`Failed to collect data for account ${account.id}:`, error);
        }
      }

      this.logger.log(`Collected data for ${accounts.length} accounts`);
    } catch (error) {
      this.logger.error('Collect platform data failed:', error);
    }
  }

  // Cron job to collect content statistics
  @Cron(CronExpression.EVERY_30_MINUTES)
  async collectContentStatistics() {
    try {
      // Get recently published content
      const content = await this.prisma.content.findMany({
        where: {
          status: 'PUBLISHED',
          publishedAt: {
            gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000), // Last 7 days
          },
        },
        include: {
          publishTasks: {
            include: {
              channels: true,
            },
          },
        },
      });

      for (const contentItem of content) {
        for (const task of contentItem.publishTasks) {
          for (const channel of task.channels) {
            if (channel.status === 'PUBLISHED' && channel.platformPostId) {
              try {
                // Collect statistics for this post
                await this.dataCollectorService.collectContentStatistics(
                  channel.platformType,
                  channel.platformPostId,
                  contentItem.id
                );
              } catch (error) {
                this.logger.error(`Failed to collect stats for ${channel.platformPostId}:`, error);
              }
            }
          }
        }
      }

      this.logger.log(`Collected statistics for ${content.length} content items`);
    } catch (error) {
      this.logger.error('Collect content statistics failed:', error);
    }
  }

  private processStatisticsData(
    statistics: any[],
    query: AnalyticsQuery
  ): AnalyticsDataPoint[] {
    // Group data based on groupBy option
    const grouped: Record<string, any[]> = {};

    for (const stat of statistics) {
      let key = '';

      switch (query.groupBy) {
        case 'day':
          key = stat.collectedAt.toISOString().split('T')[0];
          break;
        case 'week':
          const weekStart = new Date(stat.collectedAt);
          weekStart.setDate(weekStart.getDate() - weekStart.getDay());
          key = weekStart.toISOString().split('T')[0];
          break;
        case 'month':
          key = stat.collectedAt.toISOString().slice(0, 7);
          break;
        case 'platform':
          key = stat.platformType;
          break;
        case 'content':
          key = stat.contentId;
          break;
        default:
          key = stat.collectedAt.toISOString().split('T')[0];
      }

      if (!grouped[key]) {
        grouped[key] = [];
      }
      grouped[key].push(stat);
    }

    // Aggregate data
    const dataPoints: AnalyticsDataPoint[] = [];

    for (const [key, items] of Object.entries(grouped)) {
      let point: AnalyticsDataPoint = {
        metrics: {},
      };

      if (query.groupBy === 'day' || query.groupBy === 'week' || query.groupBy === 'month') {
        point.date = key;
      } else if (query.groupBy === 'platform') {
        point.platform = key as PlatformType;
      } else if (query.groupBy === 'content') {
        point.contentId = key;
      }

      // Aggregate metrics
      for (const metric of query.metrics || ['views', 'likes', 'comments', 'shares']) {
        let value = 0;

        switch (query.aggregation) {
          case 'sum':
            value = items.reduce((sum, item) => sum + (item[metric] || 0), 0);
            break;
          case 'avg':
            value = items.reduce((sum, item) => sum + (item[metric] || 0), 0) / items.length;
            break;
          case 'max':
            value = Math.max(...items.map(item => item[metric] || 0));
            break;
          case 'min':
            value = Math.min(...items.map(item => item[metric] || 0));
            break;
        }

        point.metrics[metric] = value;
      }

      dataPoints.push(point);
    }

    return dataPoints.sort((a, b) => {
      if (a.date && b.date) {
        return a.date.localeCompare(b.date);
      }
      return 0;
    });
  }

  private generateSummary(dataPoints: AnalyticsDataPoint[], query: AnalyticsQuery): AnalyticsSummary {
    const totalViews = dataPoints.reduce((sum, dp) => sum + (dp.metrics.views || 0), 0);
    const totalLikes = dataPoints.reduce((sum, dp) => sum + (dp.metrics.likes || 0), 0);
    const totalComments = dataPoints.reduce((sum, dp) => sum + (dp.metrics.comments || 0), 0);
    const totalShares = dataPoints.reduce((sum, dp) => sum + (dp.metrics.shares || 0), 0);

    const avgEngagement = totalViews > 0 ? (totalLikes + totalComments + totalShares) / totalViews * 100 : 0;

    // Find top performing content
    const topPerformingContent = [];
    if (query.contentIds) {
      const contentMetrics = query.contentIds.map(contentId => {
        const contentData = dataPoints.filter(dp => dp.contentId === contentId);
        const totalEngagement = contentData.reduce((sum, dp) =>
          sum + (dp.metrics.likes || 0) + (dp.metrics.comments || 0) + (dp.metrics.shares || 0), 0
        );
        return { contentId, score: totalEngagement };
      }).sort((a, b) => b.score - a.score).slice(0, 5);

      topPerformingContent.push(...contentMetrics);
    }

    // Calculate growth rate (comparing first and last period)
    let growthRate = 0;
    if (dataPoints.length >= 2) {
      const first = dataPoints[0].metrics.views || 0;
      const last = dataPoints[dataPoints.length - 1].metrics.views || 0;
      growthRate = first > 0 ? ((last - first) / first) * 100 : 0;
    }

    return {
      totalViews,
      totalLikes,
      totalComments,
      totalShares,
      avgEngagement,
      topPerformingContent,
      growthRate,
    };
  }

  private groupStatisticsByPeriod(statistics: any[], period: string): Record<string, any[]> {
    const grouped: Record<string, any[]> = {};

    for (const stat of statistics) {
      let key = '';

      switch (period) {
        case 'daily':
          key = stat.collectedAt.toISOString().split('T')[0];
          break;
        case 'weekly':
          const weekStart = new Date(stat.collectedAt);
          weekStart.setDate(weekStart.getDate() - weekStart.getDay());
          key = weekStart.toISOString().split('T')[0];
          break;
        case 'monthly':
          key = stat.collectedAt.toISOString().slice(0, 7);
          break;
      }

      if (!grouped[key]) {
        grouped[key] = [];
      }
      grouped[key].push(stat);
    }

    return grouped;
  }

  private calculateTrends(metrics: { [key: string]: number[] }): TrendAnalysis['trends'] {
    const trends: TrendAnalysis['trends'] = {};

    for (const [key, values] of Object.entries(metrics)) {
      if (values.length < 2) {
        trends[key] = 'stable';
        continue;
      }

      const first = values.slice(0, Math.floor(values.length / 2)).reduce((a, b) => a + b, 0) / Math.floor(values.length / 2);
      const second = values.slice(Math.floor(values.length / 2)).reduce((a, b) => a + b, 0) / Math.ceil(values.length / 2);

      const change = ((second - first) / first) * 100;

      if (change > 5) {
        trends[key] = 'up';
      } else if (change < -5) {
        trends[key] = 'down';
      } else {
        trends[key] = 'stable';
      }
    }

    return trends;
  }

  private predictNextPeriod(metrics: { [key: string]: number[] }): TrendAnalysis['predictions'] {
    const predictions: Partial<ContentStatistics> = {};
    const confidence = 0.7; // 70% confidence

    for (const [key, values] of Object.entries(metrics)) {
      if (values.length < 3) {
        predictions[key] = values[values.length - 1];
        continue;
      }

      // Simple linear regression
      const n = values.length;
      const x = Array.from({ length: n }, (_, i) => i);
      const y = values;

      const sumX = x.reduce((a, b) => a + b, 0);
      const sumY = y.reduce((a, b) => a + b, 0);
      const sumXY = x.reduce((sum, xi, i) => sum + xi * y[i], 0);
      const sumXX = x.reduce((sum, xi) => sum + xi * xi, 0);

      const slope = (n * sumXY - sumX * sumY) / (n * sumXX - sumX * sumX);
      const intercept = (sumY - slope * sumX) / n;

      const nextValue = slope * n + intercept;
      predictions[key] = Math.max(0, nextValue); // Ensure non-negative
    }

    return {
      nextPeriod: predictions,
      confidence,
    };
  }

  private calculateGrowth(previous: any, current: any): number {
    const metrics = ['followers', 'posts', 'totalViews', 'totalLikes', 'totalComments'];
    let growthSum = 0;
    let count = 0;

    for (const metric of metrics) {
      if (previous[metric] && current[metric]) {
        const growth = ((current[metric] - previous[metric]) / previous[metric]) * 100;
        growthSum += growth;
        count++;
      }
    }

    return count > 0 ? growthSum / count : 0;
  }
}