import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { json, urlencoded } from 'express';
import * as fs from 'fs';
import * as path from 'path';
import { AppModule } from './app.module';
import { AllExceptionsFilter } from './common/http.filter';
import { TaskService } from './modules/task.service';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { bodyParser: false });
  app.enableCors({ origin: true, credentials: true });
  app.use(json({ limit: '25mb' }));
  app.use(urlencoded({ extended: true, limit: '25mb' }));
  app.useGlobalFilters(new AllExceptionsFilter());

  const uploadDir = process.env.UPLOAD_DIR || path.resolve(process.cwd(), 'storage', 'uploads');
  fs.mkdirSync(uploadDir, { recursive: true });
  // 静态访问（头像/历史兼容路径）；文件下载统一走 /api/im/files/:id（带权限与过期校验）
  app.useStaticAssets(uploadDir, { prefix: '/uploads' });

  const port = Number(process.env.PORT || 3001);
  const host = process.env.HOST || '0.0.0.0';
  await app.listen(port, host);
  const tasks = app.get(TaskService);
  // eslint-disable-next-line no-console
  console.log(`[zxchat-im-server] listening on :${port} (task mode: ${tasks.mode})`);
}

void bootstrap();
