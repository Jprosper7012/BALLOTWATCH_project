import { test,expect } from "@playwright/test";
import { generateSync } from "otplib";
test("sign-in page and protected API reject demo roles",async({page,request})=>{
 await page.goto("/");
 await expect(page).toHaveURL(/\/login$/);
 await expect(page.getByRole("heading",{name:"BallotWatch sign in"})).toBeVisible();
 const origin=new URL(page.url()).origin;
 const denied=await request.get("/api/export?type=audit",{headers:{cookie:"bw_role=super_administrator"}});
 expect(denied.status()).toBe(401);
 const forged=await request.post("/api/session",{headers:{origin},data:{role:"super_administrator"}});
 expect(forged.status()).toBe(400);
});
test("password and authenticator sign in and sign out",async({page})=>{
 const {BW_TEST_EMAIL:email,BW_TEST_PASSWORD:password,BW_TEST_TOTP_SECRET:secret}=process.env;
 test.skip(!email || !password || !secret,"Provision an isolated test account first");
 await page.goto("/login");
 await page.getByLabel("Email").fill(email!);
 await page.getByLabel("Password").fill(password!);
 await page.getByRole("button",{name:"Sign in"}).click();
 await page.getByLabel("Authenticator or recovery code").fill(generateSync({secret:secret!}));
 await page.getByRole("button",{name:"Verify code"}).click();
 await expect(page).toHaveURL(/\/overview$/);
 await page.goto("/overview");
 await page.getByRole("button",{name:"Sign out"}).click();
 await expect(page).toHaveURL(/\/login$/);
});
