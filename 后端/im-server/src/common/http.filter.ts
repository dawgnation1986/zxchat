import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';
import type { Response } from 'express';

/** 统一错误响应：`{ ok:false, error }` */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('HttpError');

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse<Response>();
    if (res.headersSent) return;
    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let error = '服务器错误';
    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const body: any = exception.getResponse();
      if (body && typeof body === 'object') {
        error = String(body.error || body.message || error);
        if (Array.isArray(error)) error = error.join('；');
      } else {
        error = String(body || error);
      }
    } else {
      const e = exception as any;
      this.logger.error(e?.message || String(e), e?.stack);
      if (e?.code === 'LIMIT_FILE_SIZE') error = '文件超出大小限制';
      else if (e?.code === 'ER_DUP_ENTRY') error = '数据已存在';
      else if (String(e?.message || '').includes('Unexpected field')) error = '上传字段不正确（应为 file）';
    }
    res.status(status).json({ ok: false, error });
  }
}
