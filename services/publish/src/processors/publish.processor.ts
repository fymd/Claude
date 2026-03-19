import { Processor, Process, OnQueueActive, OnQueueCompleted, OnQueueFailed } from '@nestjs/bull';
import { Job } from 'bull';
import { Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { PublishStatus } from '@media-platform/shared';
import { PlatformAdapterFactory } from '../platforms/platform-adapter.factory';

@Processor('publish-queue')
export class PublishProcessor {
  private readonly logger = new Logger(PublishProcessor.name);

  constructor(
    private prisma: PrismaService,
    private platformAdapterFactory: PlatformAdapterFactory,
  ) {}

  @OnQueueActive()
  onActive(job: Job) {
    this.logger.log(`Processing publish job ${job.id} for task ${job.data.taskId}`);
  }

  @OnQueueCompleted()
  onCompleted(job: Job, result: any) {
    this.logger.log(`Completed publish job ${job.id} with result:`, result);
  }

  @OnQueueFailed()
  onFailed(job: Job, err: Error) {
    this.logger.error(`Failed publish job ${job.id}: ${err.message}`);
  }

  @Process('publish-content')
  async publishContent(job: Job<{ taskId: string }>) {
    const { taskId } = job.data;

    try {
      // Get task with channels
      const task = await this.prisma.publishTask.findUnique({
        where: { id: taskId },
        include: {
          channels: {
            include: {
              account: true,
            },
          },
          content: true,
        },
      });

      if (!task) {
        throw new Error(`Task ${taskId} not found`);
      }

      // Update task status to processing
      await this.prisma.publishTask.update({
        where: { id: taskId },
        data: {
          status: PublishStatus.PROCESSING,
          startedAt: new Date(),
        },
      });

      // Process each channel
      const results = [];
      let successCount = 0;
      let failureCount = 0;

      for (const channel of task.channels) {
        try {
          // Get platform adapter
          const adapter = this.platformAdapterFactory.getAdapter(channel.platformType);

          // Check account is valid
          if (channel.account.status !== 'ACTIVE') {
            throw new Error(`Platform account is not active`);
          }

          // Update channel status to processing
          await this.prisma.publishChannel.update({
            where: { id: channel.id },
            data: {
              status: PublishStatus.PROCESSING,
              retryCount: channel.retryCount + 1,
            },
          });

          // Publish to platform
          const publishResult = await adapter.publish({
            content: channel.content as any,
            account: channel.account,
          });

          // Update channel with result
          await this.prisma.publishChannel.update({
            where: { id: channel.id },
            data: {
              status: PublishStatus.PUBLISHED,
              publishedUrl: publishResult.url,
              platformPostId: publishResult.postId,
              publishedAt: new Date(),
            },
          });

          successCount++;
          results.push({
            channelId: channel.id,
            platformType: channel.platformType,
            success: true,
            url: publishResult.url,
            postId: publishResult.postId,
          });

          this.logger.log(`Published to ${channel.platformType} successfully`);
        } catch (error) {
          failureCount++;
          const errorMessage = error instanceof Error ? error.message : 'Unknown error';

          // Update channel with error
          await this.prisma.publishChannel.update({
            where: { id: channel.id },
            data: {
              status: PublishStatus.FAILED,
              errorMessage,
            },
          });

          results.push({
            channelId: channel.id,
            platformType: channel.platformType,
            success: false,
            error: errorMessage,
          });

          this.logger.error(`Failed to publish to ${channel.platformType}: ${errorMessage}`);
        }
      }

      // Update task status
      const taskStatus = failureCount === 0 ? PublishStatus.PUBLISHED : PublishStatus.FAILED;
      const errorCount = task.errorCount + (failureCount > 0 ? 1 : 0);

      await this.prisma.publishTask.update({
        where: { id: taskId },
        data: {
          status: taskStatus,
          completedAt: new Date(),
          errorCount,
          result: {
            successCount,
            failureCount,
            results,
            duration: Date.now() - job.processedOn!,
          },
        },
      });

      // Log the publish result
      await this.prisma.publishLog.create({
        data: {
          taskId,
          level: failureCount === 0 ? 'info' : 'error',
          message: `Publish completed: ${successCount} success, ${failureCount} failure`,
          metadata: {
            successCount,
            failureCount,
            results,
          },
        },
      });

      // If task failed and hasn't reached max retries, schedule retry
      if (taskStatus === PublishStatus.FAILED && errorCount < task.maxRetries) {
        const retryDelay = this.calculateRetryDelay(errorCount);
        const retryAfter = new Date(Date.now() + retryDelay);

        await this.prisma.publishTask.update({
          where: { id: taskId },
          data: {
            retryAfter,
          },
        });

        // Add retry job to queue
        await job.queue.add(
          'publish-content',
          { taskId },
          {
            delay: retryDelay,
            priority: 5, // High priority for retries
          }
        );
      }

      return {
        success: failureCount === 0,
        results,
      };
    } catch (error) {
      this.logger.error(`Publish task ${taskId} failed:`, error);

      // Update task status to failed
      await this.prisma.publishTask.update({
        where: { id: taskId },
        data: {
          status: PublishStatus.FAILED,
          completedAt: new Date(),
        },
      });

      // Log error
      await this.prisma.publishLog.create({
        data: {
          taskId,
          level: 'error',
          message: error instanceof Error ? error.message : 'Unknown error',
          metadata: {
            error: error,
          },
        },
      });

      throw error;
    }
  }

  private calculateRetryDelay(attemptNumber: number): number {
    // Exponential backoff: 5s, 15s, 35s, 75s, 155s
    const baseDelay = 5000; // 5 seconds
    const maxDelay = 300000; // 5 minutes
    const delay = baseDelay * Math.pow(2, attemptNumber - 1) + 5000;
    return Math.min(delay, maxDelay);
  }
}