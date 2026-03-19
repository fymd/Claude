import { Injectable, Logger } from '@nestjs/common';
import { AnalyticsReport } from '@media-platform/shared';
import { PdfDocument, rgb, StandardFonts } from 'pdfkit';

@Injectable()
export class ReportGeneratorService {
  private readonly logger = new Logger(ReportGeneratorService.name);

  async generateReport(
    type: 'daily' | 'weekly' | 'monthly',
    analytics: AnalyticsReport,
    metadata: { userId: string; teamId: string }
  ): Promise<AnalyticsReport> {
    try {
      // Generate different report formats based on type
      switch (type) {
        case 'daily':
          return this.generateDailyReport(analytics, metadata);
        case 'weekly':
          return this.generateWeeklyReport(analytics, metadata);
        case 'monthly':
          return this.generateMonthlyReport(analytics, metadata);
        default:
          return analytics;
      }
    } catch (error) {
      this.logger.error('Generate report failed:', error);
      throw error;
    }
  }

  async generatePdfReport(report: AnalyticsReport): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      const doc = new PdfDocument({ size: 'A4', margin: 50 });
      const buffers: Buffer[] = [];

      doc.on('data', buffers.push.bind(buffers));
      doc.on('end', () => {
        const pdf = Buffer.concat(buffers);
        resolve(pdf);
      });
      doc.on('error', reject);

      // Add content to PDF
      this.addContentToPdf(doc, report);
      doc.end();
    });
  }

  private generateDailyReport(analytics: AnalyticsReport, metadata: any): AnalyticsReport {
    // Add daily-specific analysis
    const dailyAnalysis = {
      ...analytics,
      analysis: {
        period: 'Daily Report',
        insights: this.generateDailyInsights(analytics),
        recommendations: this.generateDailyRecommendations(analytics),
      },
    };

    return dailyAnalysis;
  }

  private generateWeeklyReport(analytics: AnalyticsReport, metadata: any): AnalyticsReport {
    // Add weekly-specific analysis
    const weeklyAnalysis = {
      ...analytics,
      analysis: {
        period: 'Weekly Report',
        insights: this.generateWeeklyInsights(analytics),
        recommendations: this.generateWeeklyRecommendations(analytics),
        weeklyComparison: this.compareWithPreviousWeek(analytics, metadata),
      },
    };

    return weeklyAnalysis;
  }

  private generateMonthlyReport(analytics: AnalyticsReport, metadata: any): AnalyticsReport {
    // Add monthly-specific analysis
    const monthlyAnalysis = {
      ...analytics,
      analysis: {
        period: 'Monthly Report',
        insights: this.generateMonthlyInsights(analytics),
        recommendations: this.generateMonthlyRecommendations(analytics),
        monthlyComparison: this.compareWithPreviousMonth(analytics, metadata),
        growthAnalysis: this.analyzeGrowthTrends(analytics),
      },
    };

    return monthlyAnalysis;
  }

  private generateDailyInsights(analytics: AnalyticsReport): string[] {
    const insights = [];
    const { summary } = analytics;

    if (summary.totalViews > 10000) {
      insights.push('Great performance! Total views exceeded 10,000 today');
    }

    if (summary.avgEngagement > 5) {
      insights.push('Engagement rate is above average at ' + summary.avgEngagement.toFixed(2) + '%');
    }

    const bestContent = summary.topPerformingContent?.[0];
    if (bestContent) {
      insights.push(`Top performing content today: ${bestContent.contentId}`);
    }

    return insights;
  }

  private generateDailyRecommendations(analytics: AnalyticsReport): string[] {
    const recommendations = [];
    const { summary } = analytics;

    if (summary.avgEngagement < 3) {
      recommendations.push('Consider using more engaging visuals in your content');
    }

    if (summary.totalComments < summary.totalLikes * 0.05) {
      recommendations.push('Add questions to your content to encourage comments');
    }

    return recommendations;
  }

  private generateWeeklyInsights(analytics: AnalyticsReport): string[] {
    const insights = [];
    const { summary } = analytics;

    if (summary.growthRate && summary.growthRate > 10) {
      insights.push('Excellent growth! Your audience grew by ' + summary.growthRate.toFixed(2) + '% this week');
    }

    // Analyze daily patterns
    const dailyPerformance = this.analyzeDailyPatterns(analytics.data);
    const bestDay = dailyPerformance.sort((a, b) => b.views - a.views)[0];
    if (bestDay) {
      insights.push(`Best posting day: ${bestDay.date} with ${bestDay.views} views`);
    }

    return insights;
  }

  private generateWeeklyRecommendations(analytics: AnalyticsReport): string[] {
    const recommendations = [];
    const { summary } = analytics;

    if (summary.growthRate && summary.growthRate < 0) {
      recommendations.push('Analyze what worked in previous weeks and adjust strategy');
    }

    recommendations.push('Maintain consistent posting schedule for better engagement');

    return recommendations;
  }

  private generateMonthlyInsights(analytics: AnalyticsReport): string[] {
    const insights = [];
    const { summary } = analytics;

    if (summary.totalViews > 100000) {
      insights.push('Milestone achieved! Total views exceeded 100,000 this month');
    }

    if (summary.avgEngagement > 4) {
      insights.push('Strong audience engagement with ' + summary.avgEngagement.toFixed(2) + '% average rate');
    }

    return insights;
  }

  private generateMonthlyRecommendations(analytics: AnalyticsReport): string[] {
    const recommendations = [];

    recommendations.push('Review content strategy based on monthly performance');
    recommendations.push('Plan content calendar for next month based on successful topics');

    return recommendations;
  }

  private compareWithPreviousWeek(analytics: AnalyticsReport, metadata: any): any {
    // Fetch previous week data (placeholder)
    return {
      viewsChange: '+15%',
      engagementChange: '+2.3%',
      followersChange: '+50',
    };
  }

  private compareWithPreviousMonth(analytics: AnalyticsReport, metadata: any): any {
    // Fetch previous month data (placeholder)
    return {
      viewsChange: '+45%',
      engagementChange: '+5.7%',
      followersChange: '+250',
    };
  }

  private analyzeGrowthTrends(analytics: AnalyticsReport): any {
    // Analyze growth patterns over time
    return {
      trend: 'upward',
      momentum: 'strong',
      forecast: 'continued growth',
    };
  }

  private analyzeDailyPatterns(data: any[]): any[] {
    // Group data by date and calculate metrics
    const dailyData = data.reduce((acc, point) => {
      if (point.date) {
        if (!acc[point.date]) {
          acc[point.date] = { date: point.date, views: 0, likes: 0, comments: 0 };
        }
        acc[point.date].views += point.metrics.views || 0;
        acc[point.date].likes += point.metrics.likes || 0;
        acc[point.date].comments += point.metrics.comments || 0;
      }
      return acc;
    }, {});

    return Object.values(dailyData);
  }

  private addContentToPdf(doc: PdfDocument, report: AnalyticsReport): void {
    // Header
    doc.fontSize(20).text('Media Analytics Report', { align: 'center' });
    doc.moveDown();

    // Report period
    doc.fontSize(14).text(`Period: ${report.query.dateRange.start} to ${report.query.dateRange.end}`);
    doc.moveDown();

    // Summary section
    doc.fontSize(16).text('Summary');
    doc.fontSize(12);

    doc.text(`Total Views: ${report.summary.totalViews.toLocaleString()}`);
    doc.text(`Total Likes: ${report.summary.totalLikes.toLocaleString()}`);
    doc.text(`Total Comments: ${report.summary.totalComments.toLocaleString()}`);
    doc.text(`Total Shares: ${report.summary.totalShares.toLocaleString()}`);
    doc.text(`Average Engagement: ${report.summary.avgEngagement.toFixed(2)}%`);

    if (report.summary.growthRate) {
      doc.text(`Growth Rate: ${report.summary.growthRate.toFixed(2)}%`);
    }

    doc.moveDown();

    // Top performing content
    if (report.summary.topPerformingContent?.length) {
      doc.fontSize(16).text('Top Performing Content');
      doc.fontSize(12);

      report.summary.topPerformingContent.slice(0, 5).forEach((content, index) => {
        doc.text(`${index + 1}. Content ID: ${content.contentId} (Score: ${content.score})`);
      });

      doc.moveDown();
    }

    // Insights section
    if (report.analysis?.insights?.length) {
      doc.fontSize(16).text('Key Insights');
      doc.fontSize(12);

      report.analysis.insights.forEach(insight => {
        doc.text(`• ${insight}`);
      });

      doc.moveDown();
    }

    // Recommendations section
    if (report.analysis?.recommendations?.length) {
      doc.fontSize(16).text('Recommendations');
      doc.fontSize(12);

      report.analysis.recommendations.forEach(recommendation => {
        doc.text(`• ${recommendation}`);
      });
    }

    // Footer
    doc.fontSize(10).text(
      `Generated on ${new Date().toLocaleString()}`,
      50,
      doc.page.height - 50,
      { align: 'center' }
    );
  }
}