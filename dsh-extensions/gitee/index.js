/** 宿主入口只注册工作台路由，客户端入口见 client.js。 */
import { registerRoutes } from './lib/router.js';

export function apply(ctx, config = {}) {
  registerRoutes(ctx, config);
}
