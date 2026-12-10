import path from 'node:path';
import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  transpilePackages: ['@lp/contracts', '@lp/characters', '@lp/avatar'],
  // Standalone-сборка: в Docker уходит только рантайм Next, без devDependencies
  // и без node_modules всего монорепо.
  output: 'standalone',
  // Корень трассировки — монорепо: иначе standalone не подхватывает workspace-пакеты
  // @lp/* и в образе layout будет не /app/apps/web/server.js.
  outputFileTracingRoot: path.resolve(import.meta.dirname, '../..'),
};

export default nextConfig;
