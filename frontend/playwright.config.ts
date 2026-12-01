import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir:'./tests',
  use:{baseURL:process.env.FINCORE_BASE_URL??'http://localhost:3000',trace:'retain-on-failure',channel:process.env.PW_CHANNEL||undefined},
  outputDir:'../evidence/test-results/browser',
  reporter:[['list']],
})

