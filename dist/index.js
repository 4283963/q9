"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
const core_1 = require("@oclif/core");
const dotenv = __importStar(require("dotenv"));
const db_1 = require("./utils/db");
dotenv.config();
const db = new db_1.Database();
process.on('uncaughtException', (error) => {
    console.error('\n[FATAL] 未捕获的异常:', error.message);
    console.error(error.stack);
    db.logError('GlobalHandler', `未捕获的异常: ${error.message}`, {
        stack: error.stack,
    }).catch(() => { });
    process.exit(1);
});
process.on('unhandledRejection', (reason) => {
    const message = reason instanceof Error ? reason.message : String(reason);
    const stack = reason instanceof Error ? reason.stack : undefined;
    console.error('\n[FATAL] 未处理的 Promise 拒绝:', message);
    if (stack) {
        console.error(stack);
    }
    db.logError('GlobalHandler', `未处理的 Promise 拒绝: ${message}`, {
        stack,
    }).catch(() => { });
});
process.on('SIGINT', async () => {
    console.log('\n[INFO] 收到中断信号，正在安全退出...');
    await db.logWarn('GlobalHandler', '用户中断程序 (SIGINT)').catch(() => { });
    process.exit(0);
});
process.on('SIGTERM', async () => {
    console.log('\n[INFO] 收到终止信号，正在安全退出...');
    await db.logWarn('GlobalHandler', '程序被终止 (SIGTERM)').catch(() => { });
    process.exit(0);
});
(0, core_1.run)(process.argv.slice(2), __dirname)
    .then(async () => {
    await db.logSuccess('GlobalHandler', 'CLI 命令执行完成').catch(() => { });
})
    .catch(async (error) => {
    console.error('CLI 执行出错:', error);
    await db.logError('GlobalHandler', `CLI 执行出错: ${error.message}`, {
        stack: error.stack,
    }).catch(() => { });
    process.exit(1);
});
