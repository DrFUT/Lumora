import {defineConfig,devices} from 'D:/MyCinema/node_modules/@playwright/test/index.js';
import {existsSync} from 'node:fs';
const run=process.env.LUMORA_DESKTOP_RUN;if(!run||!/^[a-z0-9-]+$/.test(run))throw Error('unique LUMORA_DESKTOP_RUN required');
const outputDir=`output/playwright/stage14-${run}`;if(process.env.LUMORA_DESKTOP_RUN_OWNER!==run){if(existsSync(outputDir))throw Error('evidence_directory_already_exists');process.env.LUMORA_DESKTOP_RUN_OWNER=run;}
const port=Number(process.env.LUMORA_DESKTOP_PORT||21403);
export default defineConfig({testDir:'./tests',testMatch:'**/*.spec.ts',testIgnore:['**/integration-detail-diagnostic.spec.ts'],fullyParallel:true,retries:0,reporter:'list',outputDir,
 use:{baseURL:`http://127.0.0.1:${port}`,trace:process.env.LUMORA_DESKTOP_CAPTURE==='1'?'retain-on-failure':'off',screenshot:'only-on-failure',video:process.env.LUMORA_DESKTOP_CAPTURE==='1'?'retain-on-failure':'off'},
 webServer:{command:`python tools/desktop-test-server.py --port ${port} --backlog ${process.env.LUMORA_DESKTOP_BACKLOG||128}`,url:`http://127.0.0.1:${port}/index.html`,reuseExistingServer:false,timeout:30000},
 projects:[{name:'chromium',use:{...devices['Desktop Chrome']}}]});
