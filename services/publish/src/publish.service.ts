import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectQueue } from '@nestjs/bull';
import { Cron, CronExpression } from '@nestjs/schedule';
import { Queue, Job } from 'bull';
import { PrismaService } from '../prisma/prisma.service';
import {
  PublishStatus,
  PublishPriority,
  CreatePublishTaskData,
  ApiResponse,
  ScheduleType
} from '@media-platform/shared';
import { PlatformAdapterFactory } from './platforms/platform-adapter.factory';

@Injectable()
export class PublishService {
  private readonly logger = new Logger(PublishService.name);

  constructor(
    private prisma: PrismaService,
    private configService: ConfigService,
    private platformAdapterFactory: PlatformAdapterFactory,
    @InjectQueue('publish-queue') private publishQueue: Queue,
  ) {}

  async createPublishTask(
    data: CreatePublishTaskData,
    userId: string,
    teamId: string
  ): Promise<ApiResponse<any>> {
    try {
      // Validate content exists
      const content = await this.prisma.content.findUnique({
        where: { id: data.contentId },
      });

      if (!content) {
        return {
          success: false,
          error: {
            code: 'CONTENT_NOT_FOUND',
            message: 'Content not found',
          },
        };
      }

      // Create publish task
      const task = await this.prisma.publishTask.create({
        data: {
          contentId: data.contentId,
          userId,
          teamId,
          status: PublishStatus.PENDING,
          priority: data.priority || PublishPriority.NORMAL,
          scheduleType: data.scheduleType || ScheduleType.IMMEDIATE,
          scheduledAt: data.scheduledAt,
          channels: {
            create: data.channels.map((channel, index) => ({
              platformType: channel.platformType,
              accountId: channel.accountId,
              content: channel.content,
            })),
          },
        },
        include: {
          channels: true,
          content: true,
        },
      });

      // Add to queue
      const delay = data.scheduledAt ?
        data.scheduledAt.getTime() - Date.now() : 0;

      await this.publishQueue.add(
        'publish-content',
        {
          taskId: task.id,
        },
        {
          delay,
          priority: this.getPriorityValue(data.priority || PublishPriority.NORMAL),
          attempts: 3,
          backoff: {
            type: 'exponential',
            delay: 5000,
          },
          removeOnComplete: 10,
          removeOnFail: 50,
        }
      );

      this.logger.log(`Created publish task ${task.id} for content ${data.contentId}`);

      return {
        success: true,
        data: task,
      };
    } catch (error) {
      this.logger.error('Create publish task failed:', error);
      throw error;
    }
  }

  async getPublishTask(id: string): Promise<ApiResponse<any>> {
    try {
      const task = await this.prisma.publishTask.findUnique({
        where: { id },
        include: {
          content: {
            select: {
              id: true,
              title: true,
              type: true,
              status: true,
            },
          },
          channels: {
            include: {
              account: {
                select: {
                  id: true,
                  accountName: true,
                  platformType: true,
                },
              },
            },
          },
        },
      });

      if (!task) {
        return {
          success: false,
          error: {
            code: 'TASK_NOT_FOUND',
            message: 'Publish task not found',
          },
        };
      }

      return {
        success: true,
        data: task,
      };
    } catch (error) {
      this.logger.error('Get publish task failed:', error);
      throw error;
    }
  }

  async getPublishTasks(
    teamId: string,
    filters?: {
      status?: PublishStatus;
      platformType?: string;
      dateFrom?: Date;
      dateTo?: Date;
      page?: number;
      limit?: number;
    }
  ): Promise<ApiResponse<any>> {
    try {
      const page = filters?.page || 1;
      const limit = filters?.limit || 20;
      const skip = (page - 1) * limit;

      const where: any = {
        teamId,
        ...(filters?.status && { status: filters.status }),
        ...(filters?.platformType && {
          channels: {
            some: {
              platformType: filters.platformType,
            },
          },
        }),
        ...(filters?.dateFrom && {
          createdAt: {
            gte: filters.dateFrom,
          },
        }),
        ...(filters?.dateTo && {
          createdAt: {
            lte: filters.dateTo,
          },
        }),
      };

      const [tasks, total] = await Promise.all([
        this.prisma.publishTask.findMany({
          where,
          include: {
            content: {
              select: {
                id: true,
                title: true,
                type: true,
                status: true,
              },
            },
            channels: true,
          },
          orderBy: {
            createdAt: 'desc',
          },
          skip,
          take: limit,
        }),
        this.prisma.publishTask.count({ where }),
      ]);

      return {
        success: true,
        data: tasks,
        meta: {
          pagination: {
            page,
            limit,
            total,
            totalPages: Math.ceil(total / limit),
          },
          timestamp: new Date().toISOString(),
          requestId: `req_${Date.now()}`,
        },
      };
    } catch (error) {
      this.logger.error('Get publish tasks failed:', error);
      throw error;
    }
  }

  async cancelPublishTask(id: string, userId: string): Promise<ApiResponse<any>> {
    try {
      // Check if task exists and user has permission
      const task = await this.prisma.publishTask.findUnique({
        where: { id },
      });

      if (!task) {
        return {
          success: false,
          error: {
            code: 'TASK_NOT_FOUND',
            message: 'Publish task not found',
          },
        };
      }

      if (task.userId !== userId) {
        return {
          success: false,
          error: {
            code: 'PERMISSION_DENIED',
            message: 'You do not have permission to cancel this task',
          },
        };
      }

      // Only allow cancellation if task is pending or scheduled
      if (task.status !== PublishStatus.PENDING && task.status !== PublishStatus.SCHEDULED) {
        return {
          success: false,
          error: {
            code: 'INVALID_STATUS',
            message: 'Task cannot be cancelled in current status',
          },
        };
      }

      // Update task status
      const updatedTask = await this.prisma.publishTask.update({
        where: { id },
        data: {
          status: PublishStatus.CANCELLED,
          completedAt: new Date(),
        },
      });

      // Remove from queue if exists
      const jobs = await this.publishQueue.getJobs(['waiting', 'delayed']);
      for (const job of jobs) {
        if (job.data.taskId === id) {
          await job.remove();
        }
      }

      this.logger.log(`Cancelled publish task ${id}`);

      return {
        success: true,
        data: updatedTask,
      };
    } catch (error) {
      this.logger.error('Cancel publish task failed:', error);
      throw error;
    }
  }

  async retryPublishTask(id: string, userId: string): Promise<ApiResponse<any>> {
    try {
      // Check if task exists and user has permission
      const task = await this.prisma.publishTask.findUnique({
        where: { id },
        include: {
          channels: true,
        },
      });

      if (!task) {
        return {
          success: false,
          error: {
            code: 'TASK_NOT_FOUND',
            message: 'Publish task not found',
          },
        };
      }

      if (task.userId !== userId) {
        return {
          success: false,
          error: {
            code: 'PERMISSION_DENIED',
            message: 'You do not have permission to retry this task',
          },
        };
      }

      // Only allow retry if task failed
      if (task.status !== PublishStatus.FAILED) {
        return {
          success: false,
          error: {
            code: 'INVALID_STATUS',
            message: 'Only failed tasks can be retried',
          },
        };
      }

      // Reset channels status
      await this.prisma.publishChannel.updateMany({
        where: { taskId: id },
        data: {
          status: PublishStatus.PENDING,
          errorMessage: null,
          retryCount: 0,
        },
      });

      // Update task status
      const updatedTask = await this.prisma.publishTask.update({
        where: { id },
        data: {
          status: PublishStatus.PENDING,
          startedAt: null,
          completedAt: null,
          errorCount: 0,
        },
      });

      // Add to queue with higher priority
      await this.publishQueue.add(
        'publish-content',
        {
          taskId: task.id,
        },
        {
          priority: PublishPriority.HIGH,
          attempts: 3,
          backoff: {
            type: 'exponential',
            delay: 3000,
          },
        }
      );

      this.logger.log(`Retrying publish task ${id}`);

      return {
        success: true,
        data: updatedTask,
      };
    } catch (error) {
      this.logger.error('Retry publish task failed:', error);
      throw error;
    }
  }

  // Cron job to check and process scheduled tasks
  @Cron(CronExpression.EVERY_MINUTE)
  async processScheduledTasks() {
    try {
      const now = new Date();

      // Find scheduled tasks that are ready to publish
      const tasks = await this.prisma.publishTask.findMany({
        where: {
          status: PublishStatus.SCHEDULED,
          scheduledAt: {
            lte: now,
          },
        },
      });

      for (const task of tasks) {
        // Update status to pending
        await this.prisma.publishTask.update({
          where: { id: task.id },
          data: {
            status: PublishStatus.PENDING,
          },
        });

        // Add to queue
        await this.publishQueue.add(
          'publish-content',
          {
            taskId: task.id,
          },
          {
            priority: this.getPriorityValue(task.priority),
            attempts: 3,
            backoff: {
              type: 'exponential',
              delay: 5000,
            },
          }
        );

        this.logger.log(`Processing scheduled task ${task.id}`);
      }
    } catch (error) {
      this.logger.error('Process scheduled tasks failed:', error);
    }
  }

  // Get queue statistics
  async getQueueStats(): Promise<ApiResponse<any>> {
    try {
      const [waiting, active, completed, failed] = await Promise.all([
        this.publishQueue.getWaiting(),
        this.publishQueue.getActive(),
        this.publishQueue.getCompleted(),
        this.publishQueue.getFailed(),
      ]);

      return {
        success: true,
        data: {
          waiting: waiting.length,
          active: active.length,
          completed: completed.length,
          failed: failed.length,
          total: waiting.length + active.length + completed.length + failed.length,
        },
      };
    } catch (error) {
      this.logger.error('Get queue stats failed:', error);
      throw error;
    }
  }

  private getPriorityValue(priority: PublishPriority): number {
    switch (priority) {
      case PublishPriority.LOW:
        return 0.5;
      case PublishPriority.NORMAL:
        return 1;
      case PublishPriority.HIGH:
        return 5;
      case PublishPriority.URGENT:
        return 10;
      default:
        return 1;
    }
  }
}