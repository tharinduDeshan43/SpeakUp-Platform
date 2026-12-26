import {defineConfig} from '@playwright/test'
process.loadEnvFile('.env')
export default defineConfig({testDir:'./tests',testMatch:'**/*.spec.ts',workers:1,timeout:60000,expect:{timeout:10000},use:{channel:process.env.PW_CHANNEL||'chrome',headless:true,viewport:{width:1440,height:960},trace:'off',screenshot:'off'}})
