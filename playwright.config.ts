import { defineConfig } from "@playwright/test";
export default defineConfig({testDir:"./auth-security/browser",use:{channel:(process.env.BW_BROWSER_CHANNEL??"chromium") as "chromium"|"msedge",baseURL:process.env.BW_TEST_ORIGIN??"http://localhost:3000",viewport:{width:1280,height:800}}});



