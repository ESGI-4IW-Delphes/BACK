import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: ['tests/integration/**/*.int.js'],
    env: {
      DATABASE_URL: 'postgres://kairos:kairos@localhost:5433/kairos_test',
      JWT_SECRET: 'integration-secret',
    },
    fileParallelism: false,
  },
})
