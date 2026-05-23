import { run } from '@oclif/core';
import * as dotenv from 'dotenv';
import { Database } from './utils/db';

dotenv.config();

const db = new Database();

process.on('uncaughtException', (error: Error) => {
  console.error('\n[FATAL] 未捕获的异常:', error.message);
  console.error(error.stack);

  db.logError('GlobalHandler', `未捕获的异常: ${error.message}`, {
    stack: error.stack,
  }).catch(() => {});

  process.exit(1);
});

process.on('unhandledRejection', (reason: unknown) => {
  const message = reason instanceof Error ? reason.message : String(reason);
  const stack = reason instanceof Error ? reason.stack : undefined;

  console.error('\n[FATAL] 未处理的 Promise 拒绝:', message);
  if (stack) {
    console.error(stack);
  }

  db.logError('GlobalHandler', `未处理的 Promise 拒绝: ${message}`, {
    stack,
  }).catch(() => {});
});

process.on('SIGINT', async () => {
  console.log('\n[INFO] 收到中断信号，正在安全退出...');
  await db.logWarn('GlobalHandler', '用户中断程序 (SIGINT)').catch(() => {});
  process.exit(0);
});

process.on('SIGTERM', async () => {
  console.log('\n[INFO] 收到终止信号，正在安全退出...');
  await db.logWarn('GlobalHandler', '程序被终止 (SIGTERM)').catch(() => {});
  process.exit(0);
});

run(process.argv.slice(2), __dirname)
  .then(async () => {
    await db.logSuccess('GlobalHandler', 'CLI 命令执行完成').catch(() => {});
  })
  .catch(async (error) => {
    console.error('CLI 执行出错:', error);
    await db.logError('GlobalHandler', `CLI 执行出错: ${error.message}`, {
      stack: error.stack,
    }).catch(() => {});
    process.exit(1);
  });
